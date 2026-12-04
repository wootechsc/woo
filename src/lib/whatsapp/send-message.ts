// ============================================================
// Outbound message send — the core that both the dashboard's
// `/api/whatsapp/send` route and the public `/api/v1/messages`
// endpoint call.
//
// Given a conversation and message params, this:
//   1. validates the params for the message type,
//   2. loads the conversation + contact + WhatsApp config,
//   3. sends to Meta (with phone-variant retry + contact auto-fix),
//   4. persists the message + updates the conversation,
//   5. pauses any active Flow run for the contact (agent stepped in).
//
// It is transport-agnostic: it takes a `SupabaseClient` and an
// `accountId` and throws `SendMessageError` on failure. The callers
// own auth, rate-limiting, body parsing, and mapping the error to
// their respective response shapes (internal `{ error }` vs the v1
// envelope). Behaviour is identical to the original inline route —
// this is a straight extraction so the public endpoint can reuse it
// without duplicating ~250 lines of Meta plumbing.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js';

import type { MediaKind } from '@/lib/whatsapp/meta-api';
import {
  resolveProvider,
  type ProviderId,
} from '@/lib/whatsapp/providers';
import {
  validateInteractivePayload,
  interactivePayloadPreviewText,
  type InteractiveMessagePayload,
} from '@/lib/whatsapp/interactive';
import { decrypt, encrypt, isLegacyFormat } from '@/lib/whatsapp/encryption';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import {
  phoneVariants,
  isRecipientNotAllowedError,
} from '@/lib/whatsapp/phone-utils';
import { resolveContactSendTarget } from '@/lib/whatsapp/wa-identity';
import type { MessageTemplate } from '@/types';
import {
  resolveTemplateRow,
  templateBodyParams,
  templateContentText,
} from '@/lib/whatsapp/template-body';

export const MEDIA_KINDS = ['image', 'video', 'document', 'audio'] as const;
export const VALID_MESSAGE_TYPES = [
  'text',
  'template',
  'interactive',
  ...MEDIA_KINDS,
] as const;

function maskPhoneForLog(phone: string) {
  return phone.length > 4 ? `****${phone.slice(-4)}` : '****';
}

/**
 * Typed failure with a machine `code` and a suggested HTTP `status`.
 * Callers map it to their own response shape (`toErrorResponse` for
 * the dashboard route, the v1 envelope for the public endpoint).
 */
export class SendMessageError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'SendMessageError';
    this.code = code;
    this.status = status;
  }
}

export interface SendMessageParams {
  conversationId: string;
  messageType: string;
  contentText?: string | null;
  mediaUrl?: string | null;
  filename?: string | null;
  templateName?: string | null;
  templateLanguage?: string | null;
  /** Legacy positional body params (only used if messageParams.body unset). */
  templateParams?: string[];
  /** Structured template params (header/body/buttons). */
  templateMessageParams?: unknown;
  /** Structured payload for `messageType === 'interactive'`. */
  interactivePayload?: InteractiveMessagePayload | null;
  replyToMessageId?: string | null;
  /** Explicit sender type (defaults to 'agent', or 'bot' for AI assistant). */
  senderType?: 'agent' | 'bot' | 'system';
  /** Auth user that initiated a human dashboard send. */
  senderId?: string | null;
  /** Flag marking message as AI generated. */
  aiGenerated?: boolean;
}

export interface SendMessageResult {
  /** Our `messages.id` (the persisted row). */
  messageId: string;
  /** Meta's `wamid` for the delivered message. */
  whatsappMessageId: string;
}

/**
 * Send a message in an existing conversation and persist it.
 *
 * `db` may be an RLS-scoped user client (dashboard) or the service-
 * role client (public API) — every query is filtered by `accountId`
 * either way, so tenancy holds regardless of which client is passed.
 */
/**
 * Validate the message-shape params (type, required content, caption
 * cap) independently of any DB state, throwing `SendMessageError` on a
 * bad payload. Exported so a caller can reject a malformed request
 * *before* it finds-or-creates a contact/conversation — otherwise an
 * invalid payload leaves an orphan empty conversation behind. The send
 * core calls this too, so validation can't be skipped.
 */
export function validateSendMessageParams(params: {
  messageType: string;
  contentText?: string | null;
  mediaUrl?: string | null;
  templateName?: string | null;
  interactivePayload?: InteractiveMessagePayload | null;
}): void {
  const { messageType, contentText, mediaUrl, templateName, interactivePayload } =
    params;

  if (!messageType) {
    throw new SendMessageError('bad_request', 'message_type is required', 400);
  }

  const isMediaKind = (MEDIA_KINDS as readonly string[]).includes(messageType);

  if (!(VALID_MESSAGE_TYPES as readonly string[]).includes(messageType)) {
    throw new SendMessageError(
      'bad_request',
      `Unsupported message_type "${messageType}"`,
      400
    );
  }

  if (messageType === 'text' && !contentText) {
    throw new SendMessageError(
      'bad_request',
      'content_text is required for text messages',
      400
    );
  }

  if (messageType === 'template' && !templateName) {
    throw new SendMessageError(
      'bad_request',
      'template_name is required for template messages',
      400
    );
  }

  // Interactive: validate the full structured payload against Meta's
  // limits up front so a bad payload 400s before we touch Meta.
  if (messageType === 'interactive') {
    const result = validateInteractivePayload(interactivePayload);
    if (!result.ok) {
      throw new SendMessageError('bad_request', result.error, 400);
    }
  }

  if (isMediaKind && !mediaUrl) {
    throw new SendMessageError(
      'bad_request',
      `media_url is required for ${messageType} messages`,
      400
    );
  }

  // Meta caps media captions at 1024 chars (audio carries none).
  if (
    isMediaKind &&
    messageType !== 'audio' &&
    typeof contentText === 'string' &&
    contentText.length > 1024
  ) {
    throw new SendMessageError(
      'bad_request',
      'Caption exceeds the 1024-character limit',
      400
    );
  }
}

export async function sendMessageToConversation(
  db: SupabaseClient,
  accountId: string,
  params: SendMessageParams
): Promise<SendMessageResult> {
  const {
    conversationId,
    messageType,
    contentText,
    mediaUrl,
    filename,
    templateName,
    templateLanguage,
    templateParams,
    templateMessageParams,
    interactivePayload,
    replyToMessageId,
  } = params;

  if (!conversationId) {
    throw new SendMessageError(
      'bad_request',
      'conversation_id is required',
      400
    );
  }

  validateSendMessageParams({
    messageType,
    contentText,
    mediaUrl,
    templateName,
    interactivePayload,
  });

  const isMediaKind = (MEDIA_KINDS as readonly string[]).includes(messageType);

  // Conversation + contact, account-scoped.
  const { data: conversation, error: convError } = await db
    .from('conversations')
    .select('*, contact:contacts(*)')
    .eq('id', conversationId)
    .eq('account_id', accountId)
    .single();

  if (convError || !conversation) {
    throw new SendMessageError('not_found', 'Conversation not found', 404);
  }

  const contact = conversation.contact;

  // A contact is addressable by phone number OR by business-scoped user
  // ID. Meta withholds the phone number for a customer who has adopted
  // a WhatsApp username, so those contacts carry only a BSUID and are
  // reached through Meta's `recipient` field instead of `to` (issue
  // #519). Phone stays preferred when we have one: only it supports the
  // trunk-prefix variant retry below.
  const resolvedTarget = resolveContactSendTarget(contact);
  if (!resolvedTarget) {
    throw new SendMessageError(
      'bad_request',
      contact?.phone
        ? 'Invalid phone number format'
        : 'Contact has no phone number or WhatsApp user ID',
      400
    );
  }
  const sendTarget = resolvedTarget.target;
  const hasValidPhone = resolvedTarget.isPhone;
  const sanitizedPhone = hasValidPhone ? sendTarget : '';

  // WhatsApp config, account-scoped.
  // Priority:
  //  1. Explicit `conversation.channel_id` (named WAHA / multi-channel instance bound to this conversation)
  //  2. Active `whatsapp_config` row (when status !== 'disconnected')
  //  3. Connected `whatsapp_channels` row (using limit(1) so multiple connected instances never fail with PGRST116)
  //  4. Any WAHA `whatsapp_channels` row for the account as fallback
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let config: any = null;

  const convChannelId = (conversation as { channel_id?: string | null })
    .channel_id;
  if (convChannelId) {
    const { data: boundChannel } = await db
      .from('whatsapp_channels')
      .select('*')
      .eq('id', convChannelId)
      .eq('account_id', accountId)
      .maybeSingle();
    if (boundChannel) {
      config = {
        id: boundChannel.id,
        account_id: boundChannel.account_id,
        phone_number_id: boundChannel.phone_number_id,
        provider: boundChannel.provider,
        access_token: boundChannel.access_token,
        status: boundChannel.connection_state,
      };
    }
  }

  if (!config) {
    const { data: wcConfig } = await db
      .from('whatsapp_config')
      .select('*')
      .eq('account_id', accountId)
      .single();
    if (wcConfig && wcConfig.status !== 'disconnected') {
      config = wcConfig;
    }
  }

  if (!config) {
    const connectedQuery = db
      .from('whatsapp_channels')
      .select('*')
      .eq('account_id', accountId)
      .eq('connection_state', 'connected');
    const { data: channel } =
      typeof connectedQuery.limit === 'function'
        ? await connectedQuery.limit(1).maybeSingle()
        : await connectedQuery.maybeSingle();

    if (channel) {
      config = {
        id: channel.id,
        account_id: channel.account_id,
        phone_number_id: channel.phone_number_id,
        provider: channel.provider,
        access_token: channel.access_token,
        status: 'connected',
      };
    }
  }

  if (!config) {
    const wahaQuery = db
      .from('whatsapp_channels')
      .select('*')
      .eq('account_id', accountId)
      .eq('provider', 'waha');
    const { data: wahaChannel } =
      typeof wahaQuery.limit === 'function'
        ? await wahaQuery.limit(1).maybeSingle()
        : await wahaQuery.maybeSingle();

    if (wahaChannel) {
      config = {
        id: wahaChannel.id,
        account_id: wahaChannel.account_id,
        phone_number_id: wahaChannel.phone_number_id,
        provider: wahaChannel.provider,
        access_token: wahaChannel.access_token,
        status: wahaChannel.connection_state,
      };
    }
  }

  if (!config) {
    throw new SendMessageError(
      'whatsapp_not_configured',
      'WhatsApp not configured. Please set up your WhatsApp integration first.',
      400
    );
  }

  let accessToken = '';
  if (config.access_token) {
    try {
      accessToken = decrypt(config.access_token);
    } catch {
      accessToken = config.access_token;
    }
  }

  // Self-heal legacy CBC ciphertexts. Fire-and-forget; idempotent.
  if (config.access_token && isLegacyFormat(config.access_token)) {
    void db
      .from('whatsapp_config')
      .update({ access_token: encrypt(accessToken) })
      .eq('id', config.id)
      .then(({ error }: { error: { message: string } | null }) => {
        if (error) {
          console.warn(
            '[send-message] access_token GCM upgrade failed:',
            error.message
          );
        }
      });
  }

  // Resolve the reply target to its Meta message_id. The parent must
  // belong to this same conversation — otherwise a caller could quote
  // messages they can't see by guessing UUIDs.
  let contextMessageId: string | undefined;
  if (replyToMessageId) {
    const { data: parent, error: parentError } = await db
      .from('messages')
      .select('message_id, conversation_id')
      .eq('id', replyToMessageId)
      .eq('conversation_id', conversationId)
      .maybeSingle();

    if (parentError || !parent) {
      throw new SendMessageError(
        'bad_request',
        'reply_to_message_id not found in this conversation',
        400
      );
    }
    if (!parent.message_id) {
      console.warn(
        '[send-message] reply target has no Meta message_id; sending without context'
      );
    } else {
      contextMessageId = parent.message_id;
    }
  }

  // Template row — needed for the send-builder's header + button
  // components AND for the body we persist. The lookup tolerates the
  // en / en_US split so a caller that omits the language still resolves
  // a row (see resolveTemplateRow).
  let templateRow: MessageTemplate | null = null;
  let sendLanguage = templateLanguage || 'en_US';
  if (messageType === 'template' && templateName) {
    const resolved = await resolveTemplateRow(
      db,
      accountId,
      templateName,
      templateLanguage
    );
    if (resolved.malformed) {
      throw new SendMessageError(
        'template_malformed',
        'Template row is malformed locally — run "Sync from Meta" in Settings to repair it.',
        500
      );
    }
    templateRow = resolved.row;
    sendLanguage = resolved.language;
  }

  const provider = resolveProvider((config.provider ?? 'meta') as ProviderId);

  if (provider.id === 'meta' && !accessToken) {
    throw new SendMessageError(
      'whatsapp_not_configured',
      'Meta WhatsApp access token is missing or invalid.',
      400
    );
  }

  const attempt = async (phone: string): Promise<string> => {
    if (messageType === 'template') {
      const result = await provider.sendTemplate({
        phoneNumberId: config.phone_number_id,
        accessToken,
        to: phone,
        templateName: templateName!,
        language: sendLanguage,
        template: templateRow ?? undefined,
        messageParams: templateMessageParams ?? undefined,
        params: templateParams || [],
        contextMessageId,
      });
      return result.messageId;
    }
    if (isMediaKind) {
      const result = await provider.sendMedia({
        phoneNumberId: config.phone_number_id,
        accessToken,
        to: phone,
        kind: messageType as MediaKind,
        link: mediaUrl!,
        caption: contentText || undefined,
        filename: filename || undefined,
        contextMessageId,
      });
      return result.messageId;
    }
    if (messageType === 'interactive') {
      const p = interactivePayload!;
      if (p.kind === 'buttons') {
        const result = await provider.sendInteractiveButtons({
          phoneNumberId: config.phone_number_id,
          accessToken,
          to: phone,
          bodyText: p.body,
          headerText: p.header || undefined,
          footerText: p.footer || undefined,
          buttons: p.buttons,
          contextMessageId,
        });
        return result.messageId;
      }
      const result = await provider.sendInteractiveList({
        phoneNumberId: config.phone_number_id,
        accessToken,
        to: phone,
        bodyText: p.body,
        buttonLabel: p.button_label,
        headerText: p.header || undefined,
        footerText: p.footer || undefined,
        sections: p.sections,
        contextMessageId,
      });
      return result.messageId;
    }
    const result = await provider.sendText({
      phoneNumberId: config.phone_number_id,
      accessToken,
      to: phone,
      text: contentText!,
      contextMessageId,
    });
    return result.messageId;
  };

  // Send via Meta — retry across phone-number variants if Meta rejects
  // with "recipient not in allowed list"; persist a working variant
  // back to the contact so the next send goes straight through.
  let waMessageId = '';
  let workingPhone = sendTarget;
  try {
    // Variants only make sense for a phone number — a BSUID is opaque
    // and has exactly one correct form, so it gets a single attempt.
    const variants = hasValidPhone ? phoneVariants(sanitizedPhone) : [sendTarget];
    let lastError: unknown = null;

    for (const variant of variants) {
      try {
        waMessageId = await attempt(variant);
        workingPhone = variant;
        lastError = null;
        break;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        // For WAHA, also retry the Brazilian 8/9 digit variant or fallback JID
        if (provider.id !== 'waha' && !isRecipientNotAllowedError(message)) {
          throw err;
        }
        lastError = err;
        console.warn(
          `[send-message] variant "${variant}" failed (${provider.id}), trying next…`
        );
      }
    }

    // For WAHA: if all phone variants failed (e.g. contact had a @lid stored or
    // WhatsApp session requires the @lid / remoteJidAlt from the last inbound message),
    // inspect the latest customer message metadata and retry with its JIDs.
    if (lastError && provider.id === 'waha') {
      try {
        const msgQuery = db
          .from('messages')
          .select('metadata')
          .eq('conversation_id', conversationId)
          .eq('sender_type', 'customer');
        const { data: lastMsg } =
          typeof msgQuery.order === 'function'
            ? await msgQuery
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle()
            : await msgQuery.maybeSingle();

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const meta = (lastMsg?.metadata as any) || {};
        const fallbackJids = [
          meta?.payload?._data?.key?.remoteJidAlt,
          meta?.resolved_phone,
          meta?.resolved_lid,
          meta?.payload?.from,
          meta?.payload?._data?.key?.remoteJid,
        ].filter(
          (v): v is string =>
            typeof v === 'string' && v.trim().length > 0 && v !== sendTarget
        );

        for (const fbJid of fallbackJids) {
          try {
            waMessageId = await attempt(fbJid);
            if (!fbJid.endsWith('@lid')) {
              workingPhone = fbJid.split('@')[0].split(':')[0].replace(/\D/g, '');
            }
            lastError = null;
            break;
          } catch (fbErr) {
            lastError = fbErr;
          }
        }
      } catch {
        // Ignore metadata lookup failure and surface lastError
      }
    }

    if (lastError) throw lastError;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unknown Meta API error';
    const prefix = provider.id === 'waha' ? 'WooChat API error' : 'Meta API error';
    console.error(`[send-message] ${prefix} for all variants:`, message);
    throw new SendMessageError('meta_error', `${prefix}: ${message}`, 502);
  }

  if (
    hasValidPhone &&
    workingPhone &&
    !workingPhone.includes('@') &&
    workingPhone !== sanitizedPhone
  ) {
    console.log(
      `[send-message] Auto-corrected contact phone: ${maskPhoneForLog(sanitizedPhone)} → ${maskPhoneForLog(workingPhone)}`
    );
    await db
      .from('contacts')
      .update({ phone: workingPhone })
      .eq('id', contact.id);
  }

  // Persist the sent message. Field names MUST match the messages
  // schema (see 001_initial_schema.sql and 070_add_messages_metadata.sql).
  // Interactive messages persist the body as content_text (so the
  // conversation-list preview reads sensibly) plus the full structured
  // payload so the thread can re-render the buttons / rows.
  //
  // Templates persist the *substituted* body. The composer pre-renders
  // and posts it as contentText; every other caller (the public API,
  // most importantly) sends none, and storing null there left the
  // Inbox rendering an empty bubble — issue #483.
  const persistedText =
    messageType === 'interactive'
      ? interactivePayload!.body
      : messageType === 'template'
        ? templateContentText(
            templateRow,
            templateBodyParams(templateParams, templateMessageParams),
            contentText
          )
        : (contentText ?? null);

  let messageRecord: { id: string } | null = null;
  const messagesTable = db.from('messages');
  const insertPayload = {
    conversation_id: conversationId,
    sender_type: params.senderType || 'agent',
    sender_id: params.senderId || null,
    content_type: messageType,
    content_text: persistedText,
    media_url: mediaUrl || null,
    template_name: templateName || null,
    interactive_payload:
      messageType === 'interactive' ? interactivePayload : null,
    message_id: waMessageId,
    status: 'sent',
    reply_to_message_id: replyToMessageId || null,
    ai_generated: params.aiGenerated ?? false,
  };

  const insertPromise =
    typeof messagesTable.upsert === 'function'
      ? messagesTable.upsert(insertPayload, { onConflict: 'conversation_id,message_id' })
      : messagesTable.insert(insertPayload);

  const { data: upsertedRecord, error: msgError } = await insertPromise
    .select()
    .maybeSingle();

  if (msgError) {
    // If upsert hit an unexpected error, attempt to check if the row already landed
    const { data: existing } = await db
      .from('messages')
      .select('id')
      .eq('conversation_id', conversationId)
      .eq('message_id', waMessageId)
      .maybeSingle();

    if (existing) {
      messageRecord = existing;
    } else {
      console.error('[send-message] error inserting sent message:', msgError);
      throw new SendMessageError(
        'db_error',
        `Message sent to WhatsApp but failed to save to DB: ${msgError.message}`,
        500
      );
    }
  } else {
    messageRecord = upsertedRecord;
  }

  // Safety fallback if neither query returned a record
  if (!messageRecord) {
    const { data: fallbackRecord } = await db
      .from('messages')
      .select('id')
      .eq('conversation_id', conversationId)
      .eq('message_id', waMessageId)
      .maybeSingle();
    messageRecord = fallbackRecord || { id: waMessageId };
  }

  const lastMessageText =
    messageType === 'interactive'
      ? interactivePayloadPreviewText(interactivePayload!)
      : persistedText || `[${messageType}]`;

  await db
    .from('conversations')
    .update({
      last_message_text: lastMessageText,
      last_message_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', conversationId);

  // Broadcast realtime update to open inboxes
  try {
    const realtimeChannel = db.channel('inbox-realtime');
    await realtimeChannel.send({
      type: 'broadcast',
      event: 'inbox_update',
      payload: {
        type: 'message',
        conversation_id: conversationId,
        message: messageRecord,
        account_id: accountId,
      },
    });
  } catch {
    // best-effort
  }

  // Stop waiting timer and record first response time if applicable
  try {
    await supabaseAdmin().rpc('record_conversation_agent_response', {
      p_conversation_id: conversationId,
    });
  } catch (slaErr) {
    // Non-fatal if RPC unavailable or mock client in tests
  }

  // Pause any active Flow run for this contact — the agent stepping in
  // is the strongest "yield, human is here" signal. Best-effort.
  try {
    const { error: pauseErr } = await supabaseAdmin()
      .from('flow_runs')
      .update({
        status: 'paused_by_agent',
        ended_at: new Date().toISOString(),
        end_reason: 'agent_replied',
      })
      .eq('account_id', accountId)
      .eq('contact_id', contact.id)
      .eq('status', 'active');
    if (pauseErr) {
      console.error('[flows] pause-on-agent-send failed:', pauseErr.message);
    }
  } catch (err) {
    console.error(
      '[flows] pause-on-agent-send threw:',
      err instanceof Error ? err.message : err
    );
  }

  // A human sending through the Inbox pauses AI replies for this
  // conversation and cancels any queued automatic batch. Best-effort:
  // never block or fail the human's message on an automation error.
  try {
    const { pauseAiOnHumanSend } = await import('@/lib/inbox/ai-control');
    await pauseAiOnHumanSend(supabaseAdmin(), {
      accountId,
      conversationId,
      actorUserId: params.senderId ?? null,
      source: 'agent_send',
    });
  } catch (err) {
    console.warn(
      '[ai-control] pause-on-human-send skipped:',
      err instanceof Error ? err.message : err
    );
  }

  return { messageId: messageRecord.id, whatsappMessageId: waMessageId };
}
