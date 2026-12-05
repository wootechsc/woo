import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { wahaSessions, chatId } from '@/lib/whatsapp/providers/waha-provider';
import { findExistingContact } from '@/lib/contacts/dedupe';
import { resolveAuditUserId } from '@/lib/api/v1/contacts';
import {
  extractNormalizedPhone,
  isGroupJid,
  isLidJid,
  isPlaceholderContactName,
  pickPushName,
} from '@/lib/whatsapp/waha-identity';

function adminDb() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

interface SyncChatItem {
  id: string;
  name?: string;
  pushName?: string;
  pushname?: string;
  picture?: string;
  isGroup?: boolean;
  lastMessage?: {
    id?: string;
    body?: string;
    timestamp?: number;
    fromMe?: boolean;
    hasMedia?: boolean;
    type?: string;
    notifyName?: string;
    pushName?: string;
    mediaUrl?: string;
    media_url?: string;
    mimetype?: string;
    filename?: string;
    _data?: {
      pushName?: string;
      notifyName?: string;
      key?: {
        remoteJid?: string;
        remoteJidAlt?: string;
        senderPn?: string;
        recipientPn?: string;
      };
    };
  };
}

function asArray<T>(value: unknown, nestedKeys: string[] = ['data', 'items', 'results', 'chats', 'groups', 'contacts', 'lids']): T[] {
  if (Array.isArray(value)) return value as T[];
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const key of nestedKeys) {
      if (Array.isArray(record[key])) return record[key] as T[];
    }
  }
  return [];
}

function normalizeJidString(raw: unknown): string {
  if (typeof raw === 'string') return raw.trim();
  if (typeof raw === 'number') return String(raw);
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (typeof obj._serialized === 'string') return obj._serialized.trim();
    if (typeof obj.jid === 'string') return obj.jid.trim();
    if (typeof obj.id === 'string') return obj.id.trim();
    if (obj.id && typeof obj.id === 'object') return normalizeJidString(obj.id);
  }
  return '';
}

function resolveSyncMessageText(entry: Record<string, any>): string | null {
  const rawNested = entry?._data?.message || entry?.message || {};
  const nested =
    rawNested?.ephemeralMessage?.message ||
    rawNested?.viewOnceMessage?.message ||
    rawNested?.viewOnceMessageV2?.message ||
    rawNested?.documentWithCaptionMessage?.message ||
    rawNested;
  const candidates = [
    entry?.body,
    typeof entry?.text === 'string' ? entry.text : null,
    entry?.text?.body,
    entry?.caption,
    nested?.conversation,
    nested?.extendedTextMessage?.text,
    nested?.imageMessage?.caption,
    nested?.videoMessage?.caption,
    nested?.documentMessage?.caption,
  ];
  const found = candidates.find(
    (c): c is string => typeof c === 'string' && c.trim().length > 0
  );
  return found?.trim() || null;
}

function toIsoTimestamp(ts?: number): string | null {
  if (!ts || !Number.isFinite(ts) || ts <= 0) return null;
  // WAHA timestamps are usually Unix seconds; convert to milliseconds if needed.
  const ms = ts < 1e12 ? ts * 1000 : ts;
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export async function POST(_request: NextRequest) {
  try {
    const supabase = await createServerClient();
    const {
      data: { user: authUser },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !authUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let { data: profile } = await supabase
      .from('profiles')
      .select('id,account_id')
      .eq('user_id', authUser.id)
      .maybeSingle();

    // The browser role may temporarily lack object privileges while grants are
    // being deployed. Authentication is already established above; resolve
    // only this user's account through the server-side client as a safe
    // fallback so synchronization does not fail with a misleading 400.
    if (!profile?.account_id) {
      const { data: adminProfile } = await adminDb()
        .from('profiles')
        .select('id,account_id')
        .eq('user_id', authUser.id)
        .maybeSingle();
      profile = adminProfile;
    }

    const accountId = profile?.account_id;
    if (!accountId) {
      return NextResponse.json(
        { error: 'No account context found' },
        { status: 400 }
      );
    }

    const db = adminDb();
    const body = (await _request.json().catch(() => ({}))) as { from?: string; to?: string };
    const requestedFrom = body.from ? new Date(body.from) : null;
    const requestedTo = body.to ? new Date(body.to) : null;
    const validFrom = requestedFrom && !Number.isNaN(requestedFrom.getTime()) ? requestedFrom : null;
    const validTo = requestedTo && !Number.isNaN(requestedTo.getTime()) ? requestedTo : null;
    const { data: channels, error: channelsError } = await db
      .from('whatsapp_channels')
      .select('id,account_id,user_id,name,phone_number_id,connection_state,import_from,import_to,ai_agent_id,human_fallback_user_id')
      .eq('account_id', accountId)
      .eq('provider', 'waha')
      .eq('connection_state', 'connected')
      .order('created_at', { ascending: true });

    if (channelsError) {
      console.error('[WhatsApp Sync] Failed to load WAHA channels:', channelsError);
      return NextResponse.json(
        { error: 'Não foi possível carregar as instâncias do WhatsApp.' },
        { status: 500 }
      );
    }

    const connectedChannels = (channels || []).filter(
      (candidate) => Boolean(candidate.phone_number_id)
    );

    if (connectedChannels.length === 0) {
      return NextResponse.json(
        {
          error:
            'Nenhuma instância do WhatsApp da WooChat API conectada encontrada para esta conta.',
        },
        { status: 404 }
      );
    }

    let syncedCount = 0;
    let totalChats = 0;
    const syncErrors: string[] = [];

    for (const channel of connectedChannels) {
      let ownerUserId = channel.user_id;
      if (!ownerUserId) {
        ownerUserId = await resolveAuditUserId(db, accountId).catch(() => null);
      }
      if (!ownerUserId) ownerUserId = authUser.id;

      const sessionName = channel.phone_number_id;
      const blockedNames = [channel.name];

      try {
        // Repair webhook configuration for sessions created before the current
        // callback/secret was deployed. This is safe and does not disconnect
        // or require scanning the QR code again.
        if (typeof wahaSessions.update === 'function') {
          await wahaSessions.update(sessionName).catch((error) => {
            console.warn(`[WhatsApp Sync] Could not refresh webhook for ${sessionName}:`, error);
          });
        }

        let chatsFetchError: string | null = null;
        // Load chats, overview (contains names + lastMessage), groups, contacts, and LID mappings in parallel.
        const [chatsRaw, overviewChatsRaw, wahaGroupsRaw, wahaContactsRaw, wahaLidsRaw] = await Promise.all([
          wahaSessions.getChats(sessionName).catch((err) => {
            const msg = err instanceof Error ? err.message : String(err);
            chatsFetchError = msg;
            console.warn(`[WhatsApp Sync] getChats failed for ${sessionName}:`, msg);
            return [];
          }),
          typeof wahaSessions.getChatsOverview === 'function'
            ? wahaSessions.getChatsOverview(sessionName, 100).catch(() => [])
            : Promise.resolve([]),
          typeof wahaSessions.getGroups === 'function'
            ? wahaSessions.getGroups(sessionName).catch(() => [])
            : Promise.resolve([]),
          typeof wahaSessions.getContacts === 'function'
            ? wahaSessions.getContacts(sessionName).catch(() => [])
            : Promise.resolve([]),
          typeof wahaSessions.getLids === 'function'
            ? wahaSessions.getLids(sessionName, 1000).catch(() => [])
            : Promise.resolve([]),
        ]);

        const chats = asArray<SyncChatItem>(chatsRaw);
        const overviewChats = asArray<SyncChatItem>(overviewChatsRaw);
        const wahaGroups = asArray<{ id?: unknown; subject?: unknown; name?: unknown; picture?: unknown }>(wahaGroupsRaw);
        const wahaContacts = asArray<{ id?: unknown; name?: unknown; pushname?: unknown; pushName?: unknown; shortName?: unknown; number?: unknown }>(wahaContactsRaw);
        const wahaLids = asArray<{ lid?: unknown; pn?: unknown }>(wahaLidsRaw);

        console.info('[WhatsApp Sync] WAHA chats loaded', {
          session: sessionName,
          channelId: channel.id,
          count: chats.length,
          overviewCount: overviewChats.length,
          groupsCount: wahaGroups.length,
          contactsCount: wahaContacts.length,
          lidsCount: wahaLids.length,
        });

        // Build LID -> normalized phone map from WAHA's bulk LID endpoint.
        const lidToPhone = new Map<string, string>();
        for (const entry of wahaLids) {
          const rawLid = normalizeJidString(entry?.lid);
          const rawPn = normalizeJidString(entry?.pn);
          if (!rawLid || !rawPn) continue;
          const normalizedPn = extractNormalizedPhone(rawPn);
          if (!normalizedPn) continue;
          const lidKey = rawLid.toLowerCase();
          lidToPhone.set(lidKey, normalizedPn);
          const lidDigits = lidKey.split('@')[0].split(':')[0].replace(/\D/g, '');
          if (lidDigits) lidToPhone.set(lidDigits, normalizedPn);
        }

        // Build contact key -> real pushName map from WAHA's contacts store.
        const contactNameByKey = new Map<string, string>();
        const registerContactName = (rawKey: unknown, name: string | null) => {
          const safeKey = normalizeJidString(rawKey);
          if (!safeKey || !name) return;
          const key = safeKey.toLowerCase();
          if (key && !contactNameByKey.has(key)) contactNameByKey.set(key, name);
          const normalized = extractNormalizedPhone(safeKey);
          if (normalized && !contactNameByKey.has(normalized)) {
            contactNameByKey.set(normalized, name);
          }
          const digits = key.split('@')[0].split(':')[0].replace(/\D/g, '');
          if (digits && !contactNameByKey.has(digits)) {
            contactNameByKey.set(digits, name);
          }
        };

        for (const contact of wahaContacts) {
          const cId = normalizeJidString(contact?.id);
          if (!cId || isGroupJid(cId)) continue;
          const bestName = pickPushName(
            [
              typeof contact.pushname === 'string' ? contact.pushname : null,
              typeof contact.pushName === 'string' ? contact.pushName : null,
              typeof contact.name === 'string' ? contact.name : null,
              typeof contact.shortName === 'string' ? contact.shortName : null,
            ],
            blockedNames
          );
          if (!bestName) continue;
          registerContactName(cId, bestName);
          if (contact.number) registerContactName(contact.number, bestName);
        }

        // Merge chats, overviewChats, and groups by ID so we keep pushName, subject, picture, and lastMessage.
        const chatMap = new Map<string, SyncChatItem>();

        for (const c of overviewChats) {
          const cid = normalizeJidString(c?.id);
          if (!cid || cid === 'status@broadcast' || cid.endsWith('@newsletter')) continue;
          chatMap.set(cid, {
            id: cid,
            name: typeof c.name === 'string' ? c.name : undefined,
            picture: typeof c.picture === 'string' ? c.picture : undefined,
            isGroup: isGroupJid(cid),
            lastMessage: c.lastMessage,
          });
        }

        for (const c of chats) {
          const cid = normalizeJidString(c?.id);
          if (!cid || cid === 'status@broadcast' || cid.endsWith('@newsletter')) continue;
          const existingItem = chatMap.get(cid);
          chatMap.set(cid, {
            id: cid,
            name: existingItem?.name || (typeof c.name === 'string' ? c.name : undefined),
            pushName:
              (typeof c.pushName === 'string' ? c.pushName : undefined) ||
              (typeof c.pushname === 'string' ? c.pushname : undefined) ||
              existingItem?.pushName,
            picture: existingItem?.picture || (typeof c.picture === 'string' ? c.picture : undefined),
            isGroup: Boolean(c.isGroup || isGroupJid(cid) || existingItem?.isGroup),
            lastMessage: existingItem?.lastMessage,
          });
        }

        for (const g of wahaGroups) {
          const gid = normalizeJidString(g?.id);
          if (!gid) continue;
          const existingItem = chatMap.get(gid);
          const groupName =
            (typeof g.subject === 'string' ? g.subject : undefined) ||
            (typeof g.name === 'string' ? g.name : undefined) ||
            existingItem?.name;
          chatMap.set(gid, {
            id: gid,
            name: groupName,
            pushName: existingItem?.pushName,
            picture: existingItem?.picture || (typeof g.picture === 'string' ? g.picture : undefined),
            isGroup: true,
            lastMessage: existingItem?.lastMessage,
          });
        }

        totalChats += chatMap.size;
        if (chatMap.size === 0 && chatsFetchError) {
          syncErrors.push(`${channel.name || sessionName}: ${String(chatsFetchError).slice(0, 180)}`);
          continue;
        }
        const nowIso = new Date().toISOString();
        let individualContactLookups = 0;

        for (const item of chatMap.values()) {
          if (!item.id || item.id === 'status@broadcast' || item.id.endsWith('@newsletter')) continue;

          try {
          const isGroup = Boolean(item.isGroup || isGroupJid(item.id));
          const isLid = !isGroup && isLidJid(item.id);
          const legacyDigits = item.id.split('@')[0].split(':')[0].replace(/\D/g, '');

          let phone = '';
          if (isGroup) {
            phone = item.id;
          } else if (isLid) {
            phone =
              lidToPhone.get(item.id.trim().toLowerCase()) ||
              lidToPhone.get(legacyDigits) ||
              '';

            if (!phone && item.lastMessage?._data?.key) {
              const key = item.lastMessage._data.key;
              for (const alt of [key.remoteJidAlt, key.senderPn, key.recipientPn]) {
                const candidatePhone = extractNormalizedPhone(alt);
                if (candidatePhone) {
                  phone = candidatePhone;
                  break;
                }
              }
            }

            if (!phone && typeof wahaSessions.resolveLid === 'function') {
              const resolved = await wahaSessions
                .resolveLid(sessionName, item.id)
                .catch(() => null);
              if (resolved?.pn) {
                phone = extractNormalizedPhone(resolved.pn);
              }
            }
          } else {
            phone = extractNormalizedPhone(item.id);
          }

          if (!phone) continue;

          const lastMsg = item.lastMessage;
          const lastMsgPushName =
            lastMsg && !lastMsg.fromMe
              ? pickPushName(
                  [
                    lastMsg._data?.pushName,
                    lastMsg._data?.notifyName,
                    lastMsg.notifyName,
                    lastMsg.pushName,
                  ],
                  blockedNames
                )
              : null;

          let resolvedPushName = isGroup
            ? (item.name && item.name.trim() ? item.name.trim() : null)
            : pickPushName(
                [
                  contactNameByKey.get(phone),
                  contactNameByKey.get(`${phone}@c.us`),
                  contactNameByKey.get(`${phone}@s.whatsapp.net`),
                  contactNameByKey.get(item.id.trim().toLowerCase()),
                  legacyDigits ? contactNameByKey.get(legacyDigits) : null,
                  item.pushName,
                  item.name,
                  lastMsgPushName,
                ],
                blockedNames
              );

          // Best-effort single-contact lookup when WAHA's bulk endpoints omitted pushName.
          if (
            !isGroup &&
            !resolvedPushName &&
            individualContactLookups < 25 &&
            typeof wahaSessions.getContact === 'function'
          ) {
            individualContactLookups++;
            const fetched =
              (await wahaSessions.getContact(sessionName, `${phone}@c.us`).catch(() => null)) ||
              (isLid
                ? await wahaSessions.getContact(sessionName, item.id).catch(() => null)
                : null);
            if (fetched) {
              resolvedPushName = pickPushName(
                [fetched.pushname, fetched.pushName, fetched.name, fetched.shortName],
                blockedNames
              );
            }
          }

          const displayName = isGroup ? (resolvedPushName || 'Grupo WhatsApp') : (resolvedPushName || phone);

          // Check existing contact (both canonical phone and legacy LID phone).
          let contactId: string | null = null;
          let avatarUrl = item.picture || null;

          const existingByPhone = isGroup
            ? (
                await db
                  .from('contacts')
                  .select('*')
                  .eq('account_id', accountId)
                  .eq('phone', phone)
                  .limit(1)
                  .maybeSingle()
              ).data
            : await findExistingContact(db, accountId, phone).catch(() => null);
          const legacyLidContact =
            isLid && legacyDigits && legacyDigits !== phone
              ? (
                  await db
                    .from('contacts')
                    .select('*')
                    .eq('account_id', accountId)
                    .eq('phone', legacyDigits)
                    .maybeSingle()
                ).data
              : null;

          // If both the real-phone contact and a legacy LID duplicate exist,
          // migrate/clean up the legacy LID contact so it stops cluttering the inbox.
          if (existingByPhone?.id && legacyLidContact?.id && legacyLidContact.id !== existingByPhone.id) {
            try {
              const { data: realConv } = await db
                .from('conversations')
                .select('id')
                .eq('account_id', accountId)
                .eq('contact_id', existingByPhone.id)
                .limit(1)
                .maybeSingle();

              if (realConv?.id) {
                await db
                  .from('conversations')
                  .delete()
                  .eq('account_id', accountId)
                  .eq('contact_id', legacyLidContact.id)
                  .eq('last_message_text', '');
              } else {
                await db
                  .from('conversations')
                  .update({ contact_id: existingByPhone.id, updated_at: nowIso })
                  .eq('account_id', accountId)
                  .eq('contact_id', legacyLidContact.id);
              }
              await db
                .from('contacts')
                .delete()
                .eq('id', legacyLidContact.id);
            } catch {
              // Best-effort cleanup of duplicate LID contact
            }
          }

          const existing = existingByPhone || legacyLidContact;

          if (existing?.id) {
            contactId = existing.id;
            const updates: Record<string, unknown> = {
              updated_at: nowIso,
            };
            const healedPhone = Boolean(isLid && existing.phone === legacyDigits && phone !== legacyDigits);
            if (healedPhone) updates.phone = phone;

            const existingHasPlaceholder = isPlaceholderContactName(existing.name, {
              phone: existing.phone,
              lidDigits: isLid ? legacyDigits : null,
              channelName: channel.name,
            });
            if (isGroup) {
              if (resolvedPushName && (existing.name !== displayName || existing.company !== 'Grupo WhatsApp')) {
                updates.name = displayName;
                updates.company = 'Grupo WhatsApp';
              }
            } else if (existingHasPlaceholder && (resolvedPushName || healedPhone)) {
              updates.name = displayName;
            }
            if (!existing.avatar_url && avatarUrl) {
              updates.avatar_url = avatarUrl;
            }
            await db.from('contacts').update(updates).eq('id', existing.id);
          } else {
            // If avatarUrl not in chat metadata, try profile picture
            if (!avatarUrl && typeof wahaSessions.getProfilePicture === 'function') {
              const picTarget = isGroup ? item.id : chatId(`${phone}@c.us`);
              const pic = await wahaSessions
                .getProfilePicture(sessionName, picTarget)
                .catch(() => null);
              if (pic?.profilePictureURL) {
                avatarUrl = pic.profilePictureURL;
              }
            }

            const { data: createdContact } = await db
              .from('contacts')
              .insert({
                account_id: accountId,
                user_id: ownerUserId,
                phone,
                name: displayName,
                company: isGroup ? 'Grupo WhatsApp' : null,
                avatar_url: avatarUrl,
              })
              .select('id')
              .single();

            contactId = createdContact?.id ?? null;
          }

          if (!contactId) continue;

          const lastMsgText = lastMsg ? resolveSyncMessageText(lastMsg as Record<string, any>) : null;
          const lastMessageText =
            lastMsgText ||
            (lastMsg?.hasMedia ? `[${lastMsg.type || 'media'}]` : '');
          const lastMessageAt = toIsoTimestamp(lastMsg?.timestamp) || nowIso;

          // Check or create conversation
          const { data: existingConv } = await db
            .from('conversations')
            .select('id,last_message_text')
            .eq('account_id', accountId)
            .eq('contact_id', contactId)
            .limit(1)
            .maybeSingle();

          const defaultAssignedAgentId = channel.ai_agent_id
            ? null
            : channel.human_fallback_user_id || null;

          let conversationId = existingConv?.id ?? null;
          if (!conversationId) {
            const { data: createdConv } = await db
              .from('conversations')
              .insert({
                account_id: accountId,
                user_id: ownerUserId,
                contact_id: contactId,
                channel_id: channel.id,
                status: 'open',
                last_message_text: lastMessageText,
                last_message_at: lastMessageAt,
                unread_count: 0,
                assigned_agent_id: defaultAssignedAgentId,
              })
              .select('id')
              .single();
            conversationId = createdConv?.id ?? null;
          } else if (!existingConv?.last_message_text && lastMessageText) {
            await db
              .from('conversations')
              .update({
                last_message_text: lastMessageText,
                last_message_at: lastMessageAt,
                channel_id: channel.id,
                updated_at: nowIso,
              })
              .eq('id', conversationId);
          }

          // Persist recent messages into `messages` so synced conversations
          // immediately show history instead of appearing empty.
          if (!conversationId) {
            continue;
          }
          const importFrom = validFrom ?? (channel.import_from ? new Date(channel.import_from) : null);
          const importTo = validTo ?? (channel.import_to ? new Date(channel.import_to) : null);
          const historyLimit = importFrom || importTo ? 50 : 25;
          const historyRaw =
            typeof wahaSessions.getChatMessages === 'function'
              ? await wahaSessions.getChatMessages(sessionName, item.id, historyLimit).catch(() => [])
              : [];
          const history = asArray<NonNullable<SyncChatItem['lastMessage']>>(historyRaw, ['messages', 'data', 'items']);
          const recent = history.length ? history : lastMsg ? [lastMsg] : [];
          for (const entry of recent.sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0))) {
            const entryText = resolveSyncMessageText(entry as Record<string, any>);
            if (!entry.id || (!entryText && !entry.hasMedia)) continue;
            const entryDate = toIsoTimestamp(entry.timestamp);
            if (importFrom && entryDate && new Date(entryDate) < importFrom) continue;
            if (importTo && entryDate && new Date(entryDate) > importTo) continue;
            const mediaUrl = entry.mediaUrl || entry.media_url || null;
            const contentType = entry.type === 'image' ? 'image' : entry.type === 'video' ? 'video' : entry.type === 'audio' || entry.type === 'ptt' ? 'audio' : entry.hasMedia ? 'document' : 'text';
            const entryMsgId =
              typeof entry.id === 'string'
                ? entry.id
                : (entry.id as { _serialized?: string; id?: string })?._serialized ||
                  (entry.id as { id?: string })?.id ||
                  String(entry.id);
            const { error } = await db
              .from('messages')
              .upsert(
                {
                  conversation_id: conversationId,
                  sender_type: entry.fromMe ? 'agent' : 'customer',
                  content_type: contentType,
                  content_text: entryText || '[Mídia]',
                  media_url: mediaUrl ? (mediaUrl.startsWith('http') ? mediaUrl : `/api/whatsapp/media/waha/${mediaUrl.replace(/^\/api\/files\//, '')}`) : null,
                  media_type: entry.mimetype || null,
                  message_id: entryMsgId,
                  status: 'delivered',
                  created_at: entryDate || lastMessageAt,
                  metadata: {
                    waha_session: sessionName,
                    channel_id: channel.id,
                    channel_name: channel.name,
                    resolved_phone: phone,
                    is_group: isGroup,
                    synced: true,
                  },
                },
                { onConflict: 'conversation_id,message_id', ignoreDuplicates: true }
              );
            if (error) {
              console.warn('[WhatsApp Sync] message upsert warning:', error.code, error.message);
            }
          }

          syncedCount++;
          } catch (chatErr) {
            console.warn(`[WhatsApp Sync] Skipped chat ${item.id}:`, chatErr instanceof Error ? chatErr.message : chatErr);
          }
        }
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        console.error(`[WhatsApp Sync] Session ${sessionName} failed:`, error);
        syncErrors.push(`${channel.name || sessionName}: ${detail.slice(0, 180)}`);
      }
    }

    if (syncedCount === 0 && syncErrors.length > 0) {
      return NextResponse.json(
        { error: 'Não foi possível sincronizar as instâncias do WhatsApp.', details: syncErrors },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      synced: syncedCount,
      totalChats,
      instances: connectedChannels.length,
      errors: syncErrors,
      warning:
        totalChats === 0
          ? 'Nenhum chat foi retornado pelas instâncias conectadas. Verifique os logs da API WAHA e o webhook da sessão.'
          : undefined,
    });
  } catch (error) {
    console.error('[WhatsApp Sync] Error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Erro ao sincronizar conversas e grupos',
      },
      { status: 500 }
    );
  }
}
