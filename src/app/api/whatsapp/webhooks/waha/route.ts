import { after, NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { findExistingContact, isUniqueViolation } from '@/lib/contacts/dedupe';
import { resolveAuditUserId } from '@/lib/api/v1/contacts';
import { handleIncomingLeadReply } from '@/lib/cadences/stop-on-reply';
import { toConnectionState } from '@/lib/whatsapp/providers/waha-connection-state';
import { wahaSessions } from '@/lib/whatsapp/providers/waha-provider';
import { extensionForMime } from '@/lib/media/filename';
import { ensureContactAvatar } from '@/lib/whatsapp/avatar';
import { dispatchInboundToFlows } from '@/lib/flows/engine';
import { dispatchInboundToAiReply } from '@/lib/ai/auto-reply';
import { dispatchInboundToEngine } from '@/lib/engine/inbound';
import { transcribeAudio } from '@/lib/voice/voicebox-client';
import { normalizeBrazilianWhatsappPhone } from '@/lib/whatsapp/phone-utils';
import {
  extractNormalizedPhone,
  isGroupJid,
  isLidJid,
  isPlaceholderContactName,
  pickPushName,
} from '@/lib/whatsapp/waha-identity';
import { classifyConversationAndTagContact } from '@/lib/ai/contact-classification';
import { dispatchN8nEvent } from '@/lib/n8n/dispatch';
import { resolveNextRoundRobinAgent } from '@/lib/routing/round-robin';
import { pauseAiOnHumanSend } from '@/lib/inbox/ai-control';

function db() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

function authorized(request: NextRequest) {
  const expected = process.env.WAHA_WEBHOOK_SECRET || process.env.WA_AKG_WEBHOOK_SECRET;
  if (!expected) return process.env.NODE_ENV !== 'production';
  // Keep the shared secret out of URLs: query strings are commonly copied to
  // access logs, proxy traces, browser history, and monitoring tools.
  const headerSecret =
    request.headers.get('x-waha-webhook-secret') ||
    request.headers.get('x-api-key');
  if (headerSecret === expected) return true;

  // Query-string fallback is only permitted if explicitly opted in via env var
  if (process.env.WAHA_ALLOW_QUERY_SECRET === 'true') {
    return request.nextUrl.searchParams.get('secret') === expected;
  }

  return false;
}

function resolveContentType(
  rawType?: string,
  mimeType?: string,
  hasMedia?: boolean
): 'text' | 'image' | 'video' | 'audio' | 'document' | 'sticker' {
  const t = String(rawType || '').toLowerCase();
  const m = String(mimeType || '').toLowerCase();
  if (t === 'sticker' || m.includes('webp')) return 'sticker';
  if (t === 'image' || m.startsWith('image/')) return 'image';
  if (t === 'video' || m.startsWith('video/')) return 'video';
  if (t === 'audio' || t === 'ptt' || t === 'voice' || m.startsWith('audio/')) {
    return 'audio';
  }
  if (t === 'document' || t === 'file' || hasMedia) return 'document';
  return 'text';
}

/**
 * WAHA has emitted more than one message shape across its engines/versions.
 * Keep the webhook tolerant here so a connected session never silently drops
 * a text message just because it arrived as a Baileys nested payload instead
 * of the legacy `body` field.
 */
function resolveMessageText(message: any): string | null {
  const rawNested = message?._data?.message || message?.message || {};
  const nested =
    rawNested?.ephemeralMessage?.message ||
    rawNested?.viewOnceMessage?.message ||
    rawNested?.viewOnceMessageV2?.message ||
    rawNested?.documentWithCaptionMessage?.message ||
    rawNested?.editedMessage?.message?.protocolMessage?.editedMessage ||
    rawNested;
  const candidates = [
    message?.body,
    typeof message?.text === 'string' ? message.text : null,
    message?.text?.body,
    message?.caption,
    nested?.conversation,
    nested?.extendedTextMessage?.text,
    nested?.imageMessage?.caption,
    nested?.videoMessage?.caption,
    nested?.documentMessage?.caption,
    nested?.buttonsResponseMessage?.selectedDisplayText,
    nested?.listResponseMessage?.title,
    nested?.templateButtonReplyMessage?.selectedDisplayText,
  ];

  const value = candidates.find(
    (candidate): candidate is string =>
      typeof candidate === 'string' && candidate.trim().length > 0,
  );
  return value?.trim() || null;
}

const SESSION_STATUS_VALUES = new Set([
  'WORKING',
  'CONNECTED',
  'ONLINE',
  'AUTHENTICATED',
  'STARTING',
  'SCAN_QR_CODE',
  'STOPPED',
  'FAILED',
  'DISCONNECTED',
]);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function resolveSenderIdentity(
  session: string,
  message: any,
  fromMe = false
) {
  const groupJidCandidate = [
    message._data?.key?.remoteJid,
    message.chatId,
    fromMe ? message.to : message.from,
    message.from,
    message.to,
  ].find((v) => isGroupJid(v));
  if (groupJidCandidate) {
    return { phone: String(groupJidCandidate), lid: null as string | null, isGroup: true };
  }
  const rawFrom = String(
    message._data?.key?.remoteJid ||
      message.chatId ||
      (fromMe ? message.to : message.from) ||
      message.from ||
      ''
  );

  // In WAHA NOWEB (Baileys), when `remoteJid` is a Linked Identity (`@lid`),
  // the real phone JID (`@s.whatsapp.net` or `@c.us`) may arrive in
  // `_data.key.remoteJidAlt`, `_data.key.participantAlt`, `_data.key.senderPn`,
  // `_data.key.recipientPn`, `message.from`, `message.to`, or `message.chatId`.
  const candidates = [
    message._data?.key?.remoteJidAlt,
    message._data?.key?.participantAlt,
    fromMe ? message._data?.key?.recipientPn : message._data?.key?.senderPn,
    message._data?.key?.senderPn,
    message._data?.key?.recipientPn,
    message._data?.Info?.SenderAlt,
    message._data?.Info?.RecipientAlt,
    message.remoteJidAlt,
    message.participantAlt,
    fromMe ? message.to : message.from,
    message.chatId,
    rawFrom,
    ...(!fromMe ? [message.sender?.id] : []),
  ].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);

  const lidCandidate =
    candidates.find((c) => isLidJid(c)) ||
    (isLidJid(rawFrom) ? rawFrom : null);

  let phone = '';
  for (const candidate of candidates) {
    const normalized = extractNormalizedPhone(candidate);
    if (normalized) {
      phone = normalized;
      break;
    }
  }

  // If only a @lid was in the webhook payload, ask WAHA's LID mapping endpoint
  if (!phone && lidCandidate && typeof wahaSessions.resolveLid === 'function') {
    const resolved = await wahaSessions
      .resolveLid(session, lidCandidate)
      .catch(() => null);
    if (resolved?.pn) {
      phone = extractNormalizedPhone(resolved.pn);
    }
  }

  return {
    phone,
    lid: lidCandidate ? lidCandidate.trim() : null,
    isGroup: false,
  };
}

async function resolveInboundMediaUrl(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
  accountId: string,
  rawMediaUrl: string | null,
  mimeType: string | null,
  externalMessageId: string | null,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  message: any
): Promise<string | null> {
  if (!rawMediaUrl && !message?._data?.message) return null;

  const fileMatch = rawMediaUrl?.match(/\/api\/files\/(.+)$/);
  const proxiedFallback = fileMatch
    ? `/api/whatsapp/media/waha/${fileMatch[1]}`
    : rawMediaUrl;

  // Attempt to mirror the media into Supabase Storage `chat-media` bucket so
  // the browser gets a fast, permanent HTTPS URL without hitting localhost:3000.
  try {
    if (!client.storage || typeof client.storage.from !== 'function') {
      return proxiedFallback;
    }

    let buffer: Buffer | null = null;
    let contentType = mimeType || 'image/jpeg';

    if (rawMediaUrl && typeof wahaSessions.downloadFile === 'function') {
      const downloaded = await wahaSessions
        .downloadFile(rawMediaUrl)
        .catch(() => null);
      if (downloaded?.buffer?.byteLength) {
        buffer = downloaded.buffer;
        contentType = mimeType || downloaded.contentType || contentType;
      }
    }

    // Fallback to embedded base64 jpegThumbnail from Baileys payload if WAHA file download failed
    if (!buffer) {
      const innerMsg = message?._data?.message || {};
      const thumbB64: string | undefined =
        innerMsg?.imageMessage?.jpegThumbnail ||
        innerMsg?.videoMessage?.jpegThumbnail ||
        message?.media?.data;
      if (typeof thumbB64 === 'string' && thumbB64.length > 0) {
        buffer = Buffer.from(
          thumbB64.replace(/^data:[^;]+;base64,/, ''),
          'base64'
        );
        contentType = 'image/jpeg';
      }
    }

    if (buffer && buffer.byteLength > 0) {
      const ext = extensionForMime(contentType);
      const safeId = (externalMessageId || `${Date.now()}`)
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(-40);
      const storagePath = `account-${accountId}/inbound/${safeId}.${ext}`;
      const bucket = client.storage.from('chat-media');
      const { error: uploadErr } = await bucket.upload(storagePath, buffer, {
        contentType,
        cacheControl: '86400',
        upsert: true,
      });
      if (!uploadErr) {
        const { data: pub } = bucket.getPublicUrl(storagePath);
        if (pub?.publicUrl) return pub.publicUrl;
      }
    }
  } catch {
    // Best-effort mirror; fall back to our authenticated WAHA media proxy route
  }

  return proxiedFallback;
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const payload = (await request.json().catch(() => null)) as any;
  if (!payload || typeof payload !== 'object') {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
  }

  // WAHA sends `{ event: "session.status" | "message", session: "...", me: { id: "55...@c.us", pushName: "..." }, payload: { ... } }`.
  const eventName =
    typeof payload.event === 'string' ? payload.event : undefined;
  const inner =
    payload.payload && typeof payload.payload === 'object'
      ? payload.payload
      : payload.event && typeof payload.event === 'object'
        ? payload.event
        : payload;

  const session = String(
    payload.session || inner.session || inner.name || 'default'
  );

  const meRawId = String(payload.me?.id || inner.me?.id || '');
  const mePhoneDigits =
    meRawId && !meRawId.endsWith('@lid')
      ? meRawId.split('@')[0].split(':')[0].replace(/\D/g, '')
      : '';

  const client = db();
  let { data: channel } = await client
    .from('whatsapp_channels')
    .select('id,account_id,user_id,name,waba_id,connection_state,human_fallback_user_id,ai_agent_id,ignore_groups')
    .eq('provider', 'waha')
    .eq('phone_number_id', session)
    .maybeSingle();

  // Global WAHA webhooks may omit the session name or report `default`.
  // The connected number comes with every event and identifies the same
  // channel without accepting arbitrary sender-controlled identifiers.
  if (!channel && mePhoneDigits) {
    const { data: channelByPhone } = await client
      .from('whatsapp_channels')
      .select('id,account_id,user_id,name,waba_id,connection_state,human_fallback_user_id,ai_agent_id,ignore_groups')
      .eq('provider', 'waha')
      .eq('waba_id', mePhoneDigits)
      .maybeSingle();
    channel = channelByPhone;
  }

  if (!channel) {
    console.warn('[waha-webhook] unknown session', {
      session,
      connectedPhone: mePhoneDigits || null,
    });
    return NextResponse.json({ error: 'Unknown WAHA session' }, { status: 404 });
  }

  // Extract the connected instance's own real phone number from `payload.me.id` (e.g. "554991439451@c.us")

  // 1. Session status update
  const rawStatus = String(inner.status || payload.status || '').toUpperCase();
  const isStatusEvent =
    eventName === 'session.status' ||
    (rawStatus && SESSION_STATUS_VALUES.has(rawStatus) && !inner.from);

  if (isStatusEvent && rawStatus) {
    const connectionState = toConnectionState(rawStatus);
    await client
      .from('whatsapp_channels')
      .update({
        connection_state: connectionState,
        ...(mePhoneDigits ? { waba_id: mePhoneDigits } : {}),
        last_error:
          connectionState === 'error'
            ? JSON.stringify(payload).slice(0, 1000)
            : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', channel.id);
  }

  // 2. Message processing (both inbound from contacts/groups and outbound from phone)
  const message =
    inner.message &&
    typeof inner.message === 'object' &&
    ('from' in inner.message || 'chatId' in inner.message || '_data' in inner.message)
      ? inner.message
      : inner;
  const fromMe = Boolean(message.fromMe);
  const rawChatId =
    message._data?.key?.remoteJid ||
    message.chatId ||
    (fromMe ? message.to : message.from) ||
    message.from ||
    null;
  const text = resolveMessageText(message);
  const mediaObj =
    message.media && typeof message.media === 'object' ? message.media : null;
  const rawMediaUrl: string | null =
    mediaObj?.url || message.mediaUrl || message.media_url || null;
  const hasMedia = Boolean(message.hasMedia || rawMediaUrl);

  if (
    rawChatId &&
    String(rawChatId) !== 'status@broadcast' &&
    (text || hasMedia)
  ) {
    // Receiving any message proves this WAHA instance is connected
    if (
      channel.connection_state !== 'connected' ||
      (mePhoneDigits && channel.waba_id !== mePhoneDigits)
    ) {
      await client
        .from('whatsapp_channels')
        .update({
          connection_state: 'connected',
          ...(mePhoneDigits ? { waba_id: mePhoneDigits } : {}),
          last_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', channel.id);
    }

    const { phone: resolvedPhone, lid, isGroup } = await resolveSenderIdentity(
      session,
      message,
      fromMe
    );

    const phone = isGroup ? resolvedPhone : normalizeBrazilianWhatsappPhone(resolvedPhone);

    if (!phone) {
      if (lid) return NextResponse.json({ error: 'Telefone do contato ainda indisponível' }, { status: 503 });
      return NextResponse.json({ accepted: true, ignored: 'empty_phone' });
    }

    let ownerUserId: string | null = channel.user_id || null;
    if (!ownerUserId) {
      ownerUserId = await resolveAuditUserId(client, channel.account_id).catch(
        () => null
      );
    }
    if (!ownerUserId) {
      return NextResponse.json(
        { error: 'Unable to resolve account owner user_id' },
        { status: 500 }
      );
    }

    // Resolve group metadata vs individual customer name
    let groupSubject: string | null = null;
    if (isGroup) {
      groupSubject =
        message._data?.chat?.name ||
        message.chat?.name ||
        message.chat?.subject ||
        message._data?.subject ||
        null;
      if (!groupSubject && typeof wahaSessions.getChat === 'function') {
        const fetchedChat = await wahaSessions
          .getChat(session, phone)
          .catch(() => null);
        groupSubject =
          fetchedChat?.name || fetchedChat?.subject || null;
      }
    }

    const mePushName = String(payload.me?.pushName || inner.me?.pushName || '').trim();
    const blockedNames = [mePushName, channel.name];

    // Customer's real name (`_data.pushName` in NOWEB/Baileys, `notifyName` in WEBJS).
    // NEVER use `payload.me.pushName` (that is the connected instance's own name!).
    let resolvedPushName: string | null = !isGroup && !fromMe
      ? pickPushName(
          [
            message._data?.pushName,
            message._data?.notifyName,
            message._data?.senderName,
            message._data?.verifiedBizName,
            message.notifyName,
            message.pushName,
            message.pushname,
            message.sender?.pushName,
            message.sender?.pushname,
            message.sender?.name,
          ],
          blockedNames
        )
      : null;

    const lidDigits = lid ? lid.split('@')[0].replace(/\D/g, '') : '';

    // Resolve or create Contact (also auto-healing any contact previously created with @lid digits)
    let contactId: string | null = null;
    let existingContact = isGroup
      ? await client
          .from('contacts')
          .select('id,name,phone,avatar_url,company')
          .eq('account_id', channel.account_id)
          .eq('phone', phone)
          .limit(1)
          .maybeSingle()
          .then((r) => r.data)
      : await findExistingContact(client, channel.account_id, phone).catch(
          () => null
        );

    if (!existingContact && lidDigits && lidDigits !== phone) {
      existingContact = await findExistingContact(
        client,
        channel.account_id,
        lidDigits
      ).catch(() => null);
    }

    // If the webhook payload did not include a pushName and the contact is new
    // or still has a placeholder/numeric/LID name, ask WAHA's contacts endpoint.
    const needsContactNameLookup =
      !isGroup &&
      !resolvedPushName &&
      (!existingContact ||
        isPlaceholderContactName(existingContact.name, {
          phone: existingContact.phone,
          lidDigits,
          channelName: channel.name,
          mePushName,
        }));

    if (needsContactNameLookup && typeof wahaSessions.getContact === 'function') {
      const contactInfo =
        (await wahaSessions.getContact(session, `${phone}@c.us`).catch(() => null)) ||
        (lid ? await wahaSessions.getContact(session, lid).catch(() => null) : null);
      if (contactInfo) {
        resolvedPushName = pickPushName(
          [
            contactInfo.pushname,
            contactInfo.pushName,
            contactInfo.name,
            contactInfo.shortName,
          ],
          blockedNames
        );
      }
    }

    const customerName: string = resolvedPushName || phone;
    const contactName = isGroup
      ? (groupSubject || 'Grupo WhatsApp')
      : customerName;

    if (existingContact?.id) {
      contactId = existingContact.id;
      const shouldUpdatePhone = Boolean(
        existingContact.phone &&
          lidDigits &&
          existingContact.phone === lidDigits &&
          phone !== lidDigits
      );
      const existingHasPlaceholderName = isPlaceholderContactName(
        existingContact.name,
        {
          phone: existingContact.phone,
          lidDigits,
          channelName: channel.name,
          mePushName,
        }
      );
      const shouldUpdateName =
        !isGroup &&
        existingHasPlaceholderName &&
        ((Boolean(resolvedPushName) && existingContact.name !== resolvedPushName) ||
          (shouldUpdatePhone && existingContact.name !== customerName));
      const shouldUpdateGroup =
        isGroup &&
        groupSubject &&
        (existingContact.name !== groupSubject ||
          existingContact.company !== 'Grupo WhatsApp');

      if (shouldUpdatePhone || shouldUpdateName || shouldUpdateGroup) {
        await client
          .from('contacts')
          .update({
            ...(shouldUpdatePhone ? { phone } : {}),
            ...(shouldUpdateName ? { name: customerName } : {}),
            ...(shouldUpdateGroup
              ? { name: groupSubject, company: 'Grupo WhatsApp' }
              : {}),
            updated_at: new Date().toISOString(),
          })
          .eq('id', existingContact.id);
      }
    } else {
      const { data: createdContact, error: contactErr } = await client
        .from('contacts')
        .insert({
          account_id: channel.account_id,
          user_id: ownerUserId,
          phone,
          name: contactName,
          company: isGroup ? 'Grupo WhatsApp' : null,
        })
        .select('id')
        .single();

      if (createdContact?.id) {
        contactId = createdContact.id;
      } else if (isUniqueViolation(contactErr)) {
        const raced = isGroup
          ? await client
              .from('contacts')
              .select('id,name,phone,avatar_url,company')
              .eq('account_id', channel.account_id)
              .eq('phone', phone)
              .limit(1)
              .maybeSingle()
              .then((r) => r.data)
          : await findExistingContact(
              client,
              channel.account_id,
              phone
            ).catch(() => null);
        contactId = raced?.id ?? null;
      }
    }

    if (!contactId) {
      return NextResponse.json(
        { error: 'Failed to resolve contact' },
        { status: 500 }
      );
    }

    // Background avatar sync if not set
    if (contactId && !existingContact?.avatar_url) {
      void ensureContactAvatar(client, contactId, phone, null, session).catch(
        () => null
      );
    }

    const contentType = resolveContentType(
      message.type,
      mediaObj?.mimetype,
      hasMedia
    );

    const isOutboundFromPhone = fromMe;
    const senderType = isOutboundFromPhone
      ? ('agent' as const)
      : ('customer' as const);

    // Group message author info (kept for payload compatibility; groups are ignored above)
    let authorName: string | null = null;
    let authorPhone: string | null = null;
    if (isGroup) {
      if (isOutboundFromPhone) {
        authorName = 'Você';
        authorPhone = mePhoneDigits || null;
      } else {
        const rawAuthor = String(
          message.participant ||
            message.author ||
            message._data?.key?.participant ||
            message.sender?.id ||
            ''
        );
        authorPhone =
          rawAuthor.split('@')[0].split(':')[0].replace(/\D/g, '') || null;
        authorName =
          message._data?.pushName ||
          message._data?.notifyName ||
          message.notifyName ||
          message.pushName ||
          authorPhone ||
          'Participante';
      }
    }

    // Audio follows the same downstream path as text. Keep the original media
    // message even when STT is unavailable, but expose the transcript to the
    // flow engine, automations and AI when possible.
    let transcript: string | null = null;
    if (!isOutboundFromPhone && contentType === 'audio' && rawMediaUrl) {
      try {
        transcript = (await transcribeAudio(rawMediaUrl)).trim() || null;
      } catch (error) {
        console.warn('[waha-webhook] audio transcription failed:', error instanceof Error ? error.message : error);
      }
    }

    // Format text: in group inbound messages, prefix with [AuthorName]: so agents see who spoke
    const effectiveText = transcript || text;
    const deliveredText =
      isGroup && !isOutboundFromPhone && effectiveText
        ? effectiveText.startsWith(`[${authorName}]:`) || effectiveText.startsWith('[')
          ? effectiveText
          : `[${authorName}]: ${effectiveText}`
        : effectiveText;

    const previewText = deliveredText || `[${contentType}]`;
    const nowIso = new Date().toISOString();

    // Resolve or create Conversation (linked to channel.id)
    const findConversation = () => client
      .from('conversations')
      .select('id,unread_count')
      .eq('account_id', channel.account_id)
      .eq('contact_id', contactId)
      .order('created_at', { ascending: true })
      .limit(1);

    const { data: existingConvRows, error: findError } = await findConversation();
    if (findError) {
      return NextResponse.json({ error: 'Failed to resolve conversation' }, { status: 500 });
    }

    let existingConv: NonNullable<typeof existingConvRows>[number] | undefined = existingConvRows?.[0];
    let conversationId = existingConv?.id;
    let conversationCreated = false;
    if (!conversationId) {
      let assignedAgentId: string | null = null;
      if (!isOutboundFromPhone) {
        assignedAgentId = channel.ai_agent_id ? null : channel.human_fallback_user_id ||
          await resolveNextRoundRobinAgent(client, channel.account_id).catch((err) => {
            console.error('[waha-webhook] round-robin assignment failed:', err);
            return null;
          });
      }

      const { data: createdConv, error: createError } = await client
        .from('conversations')
        .insert({
          account_id: channel.account_id,
          user_id: ownerUserId,
          contact_id: contactId,
          channel_id: channel.id,
          status: 'open',
          last_message_text: previewText,
          last_message_at: nowIso,
          unread_count: 0,
          assigned_agent_id: assignedAgentId,
        })
        .select('id')
        .single();
      if (isUniqueViolation(createError)) {
        const { data: racedRows } = await findConversation();
        existingConv = racedRows?.[0];
      }
      conversationId = createdConv?.id ?? existingConv?.id;
      conversationCreated = Boolean(createdConv?.id);
      if (!conversationId) {
        return NextResponse.json({ error: 'Failed to create conversation' }, { status: 500 });
      }
    }

    if (conversationId) {
      const externalMessageId =
        typeof message.id === 'string'
          ? message.id
          : message.id && typeof message.id === 'object'
            ? typeof message.id._serialized === 'string'
              ? message.id._serialized
              : typeof message.id.id === 'string'
                ? message.id.id
                : null
            : null;
      const finalMediaUrl = hasMedia
        ? await resolveInboundMediaUrl(
            client,
            channel.account_id,
            rawMediaUrl,
            mediaObj?.mimetype || null,
            externalMessageId,
            message
          )
        : null;

      const msgRow = {
        conversation_id: conversationId,
        sender_type: senderType,
        content_type: contentType,
        content_text: deliveredText,
        media_url: finalMediaUrl,
        media_type: mediaObj?.mimetype || null,
        message_id: externalMessageId,
        status: 'delivered' as const,
        metadata: {
          ...payload,
          waha_session: session,
          channel_id: channel.id,
          channel_name: channel.name,
          resolved_phone: phone,
          resolved_lid: lid,
          is_group: isGroup,
          author_phone: authorPhone,
          author_name: authorName,
          from_me: isOutboundFromPhone,
          ...(transcript ? { transcription: transcript, transcription_source: 'voicebox' } : {}),
        },
      };

      const msgTable = client.from('messages');
      const isDirectInbound = !isOutboundFromPhone && !isGroup;
      const stableMessageId = typeof message.id === 'string' && message.id.trim()
        ? message.id
        : null;

      // A fromMe message that is not already in our database is a human
      // reply sent from the phone itself. Echoes of messages our own
      // integration sent already exist (or are persisted by the send
      // API) and must NOT pause the bot.
      let outboundAlreadyPersisted = false;
      if (isOutboundFromPhone && externalMessageId) {
        const { data: priorOutbound } = await client
          .from('messages')
          .select('id')
          .eq('conversation_id', conversationId)
          .eq('message_id', externalMessageId)
          .limit(1)
          .maybeSingle();
        outboundAlreadyPersisted = Boolean(priorOutbound?.id);
      }
      // Only the delivery that inserts this message can emit message.received.
      const shouldDeduplicate = isDirectInbound && stableMessageId !== null;
      let { data: insertedRows, error: messageError } = shouldDeduplicate
        ? await msgTable.upsert(msgRow, {
            onConflict: 'conversation_id,message_id',
            ignoreDuplicates: true,
          }).select('id')
        : externalMessageId
          ? await msgTable.upsert(msgRow, { onConflict: 'conversation_id,message_id' })
          : await msgTable.insert(msgRow);

      // Defensive fallback for fresh databases that haven't yet created
      // idx_messages_conversation_message_id (SQLSTATE 42P10): never drop a
      // live WhatsApp message because of a missing ON CONFLICT index.
      if (messageError && (messageError as { code?: string }).code === '42P10') {
        let alreadyExists = false;
        if (externalMessageId) {
          const { data: existingMsg } = await client
            .from('messages')
            .select('id')
            .eq('conversation_id', conversationId)
            .eq('message_id', externalMessageId)
            .limit(1)
            .maybeSingle();
          alreadyExists = Boolean(existingMsg?.id);
        }
        if (alreadyExists) {
          insertedRows = [];
          messageError = null;
        } else {
          const fallbackRes = await client
            .from('messages')
            .insert(msgRow)
            .select('id');
          insertedRows = fallbackRes.data;
          messageError = fallbackRes.error;
        }
      }

      const emitConversation = isDirectInbound && conversationCreated;
      const emitMessage = !messageError && shouldDeduplicate && Boolean(insertedRows?.length);
      if (emitConversation || emitMessage) {
        after(async () => {
          const thread = { conversation_id: conversationId, contact_id: contactId };
          if (emitConversation) {
            await dispatchN8nEvent(client, channel.account_id, 'conversation.created', thread);
          }
          if (emitMessage) {
            await dispatchN8nEvent(client, channel.account_id, 'message.received', {
              ...thread,
              whatsapp_message_id: stableMessageId,
              content_type: contentType,
              text: deliveredText,
            });
          }
        });
      }

      if (messageError) {
        console.error('[waha-webhook] message persistence failed:', messageError);
        return NextResponse.json({ error: 'Failed to persist message' }, { status: 500 });
      }
      if (shouldDeduplicate && !insertedRows?.length) {
        return NextResponse.json({ accepted: true });
      }

      if (existingConv || !isOutboundFromPhone) {
        const unreadCount = existingConv?.unread_count ?? 0;
        await client
          .from('conversations')
          .update({
            status: 'open',
            channel_id: channel.id,
            last_message_text: previewText,
            last_message_at: nowIso,
            unread_count: isOutboundFromPhone ? unreadCount : unreadCount + 1,
            ...(!isOutboundFromPhone
              ? channel.ai_agent_id
                ? { assigned_agent_id: null }
                : channel.human_fallback_user_id
                  ? { assigned_agent_id: channel.human_fallback_user_id }
                  : {}
              : {}),
            updated_at: nowIso,
          })
          .eq('id', conversationId);
      }

      // Human reply sent from the phone (not an echo of an integration
      // send) pauses AI and cancels queued automatic replies.
      if (isOutboundFromPhone && !isGroup && !outboundAlreadyPersisted) {
        await pauseAiOnHumanSend(client, {
          accountId: channel.account_id,
          conversationId,
          actorUserId: null,
          source: 'phone',
          reason: 'Mensagem enviada pelo celular',
        });
      }

      // Trigger cadence stop-on-reply (best-effort, inbound only)
      if (!isOutboundFromPhone) {
        if (!isGroup) await classifyConversationAndTagContact({
          db: client,
          accountId: channel.account_id,
          contactId,
          conversationId,
          userId: ownerUserId,
        }).catch((error: unknown) => console.warn('[waha-webhook] contact classification failed:', error));

        if (!isGroup) await handleIncomingLeadReply({
          accountId: channel.account_id,
          phone,
          replyContent: text || undefined,
        }).catch(() => null);

        await dispatchInboundToEngine(client, channel.account_id, {
          contactId,
          contactPhone: phone,
          contactName,
          messageText: text || '',
          conversationId,
          channelId: channel.id,
          messageId: externalMessageId,
          metadata: { provider: 'waha', session },
        }).catch((err) => console.error('[woodesk-engine] WAHA inbound dispatch failed:', err));

        // Dispatch inbound message to Flows engine (official + non-official parity)
        const channelIgnoresGroups = channel.ignore_groups !== false;
        if (!isGroup || !channelIgnoresGroups) {
          const flowRes = await dispatchInboundToFlows({
            accountId: channel.account_id,
            userId: ownerUserId,
            contactId,
            conversationId,
            channelId: channel.id,
            message: {
              kind: 'text',
              text: deliveredText || '',
              meta_message_id: externalMessageId || '',
            },
            isFirstInboundMessage: (existingConv?.unread_count ?? 0) === 0,
          }).catch((err) => {
            console.error('[waha-webhook] dispatchInboundToFlows error:', err);
            return { consumed: false };
          });

          // Trigger AI Auto-reply when message was not consumed by a deterministic flow
          if (!flowRes?.consumed && deliveredText && deliveredText.trim().length > 0) {
            await dispatchInboundToAiReply({
              accountId: channel.account_id,
              conversationId,
              contactId,
              configOwnerUserId: ownerUserId || channel.user_id || channel.account_id,
              inboundMessageId: externalMessageId || undefined,
            }).catch((aiErr) => {
              console.error('[waha-webhook] dispatchInboundToAiReply error:', aiErr);
            });
          }
        }
      }
    }
  }

  return NextResponse.json({ accepted: true });
}
