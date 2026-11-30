import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { wahaSessions, chatId } from '@/lib/whatsapp/providers/waha-provider';
import { findExistingContact } from '@/lib/contacts/dedupe';
import { resolveAuditUserId } from '@/lib/api/v1/contacts';
import { normalizeBrazilianWhatsappPhone } from '@/lib/whatsapp/phone-utils';

function adminDb() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

export async function POST(request: NextRequest) {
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
    const { data: channels, error: channelsError } = await db
      .from('whatsapp_channels')
      .select('id,account_id,user_id,name,phone_number_id,connection_state')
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
      try {
        // Repair webhook configuration for sessions created before the current
        // callback/secret was deployed. This is safe and does not disconnect
        // or require scanning the QR code again.
        if (typeof wahaSessions.update === 'function') {
          await wahaSessions.update(sessionName).catch((error) => {
            console.warn(`[WhatsApp Sync] Could not refresh webhook for ${sessionName}:`, error);
          });
        }

        // Contacts are individual people only. Groups are intentionally not
        // fetched or persisted.
        const chats = await wahaSessions.getChats(sessionName);
        console.info('[WhatsApp Sync] WAHA chats loaded', {
          session: sessionName,
          channelId: channel.id,
          count: Array.isArray(chats) ? chats.length : 0,
        });

        // Deduplicate chats by ID.
        const chatMap = new Map<
          string,
          { id: string; name?: string; picture?: string; isGroup?: boolean }
        >();

        for (const c of chats) {
          if (c.id && !c.id.endsWith('@g.us')) {
            chatMap.set(c.id, {
              id: c.id,
              name: c.pushName || c.name,
              picture: c.picture,
              isGroup: Boolean(c.isGroup || c.id.endsWith('@g.us')),
            });
          }
        }

        totalChats += chatMap.size;
        const nowIso = new Date().toISOString();

        for (const item of chatMap.values()) {
          if (!item.id || item.id === 'status@broadcast') continue;

          const isGroup = Boolean(item.isGroup || item.id.endsWith('@g.us'));
          if (isGroup) continue;
          const isLid = item.id.endsWith('@lid');
          const peer = isLid
            ? (await wahaSessions.resolveLid(sessionName, item.id).catch(() => null))?.pn
            : item.id;
          if (!peer || !/^\+?\d+(?::\d+)?(?:@(?:c\.us|s\.whatsapp\.net))?$/.test(peer)) continue;
          const phone = normalizeBrazilianWhatsappPhone(peer.split('@')[0].split(':')[0]);

          if (!phone) continue;

          const displayName = item.name && !/^[+\d@.:\s-]+(?:lid)?$/.test(item.name) ? item.name : phone;

          // Check existing contact
          let contactId: string | null = null;
          let avatarUrl = item.picture || null;

          const legacyPhone = item.id.split('@')[0].split(':')[0];
          const existing = await findExistingContact(db, accountId, phone) ||
            (isLid ? (await db.from('contacts').select('*').eq('account_id', accountId)
              .eq('phone', legacyPhone).maybeSingle()).data : null);

          if (existing?.id) {
        contactId = existing.id;
        const updates: Record<string, unknown> = {
          updated_at: nowIso,
        };
        if (isLid && existing.phone === legacyPhone) updates.phone = phone;
        if (!existing.name || existing.name === existing.phone || existing.name === channel.name)
          updates.name = displayName;
        if (!existing.avatar_url && avatarUrl) {
          updates.avatar_url = avatarUrl;
        }
        await db.from('contacts').update(updates).eq('id', existing.id);
          } else {
        // If avatarUrl not in chat metadata, try profile picture
        if (!avatarUrl) {
          const pic = await wahaSessions
            .getProfilePicture(sessionName, chatId(item.id))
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
            company: null,
            avatar_url: avatarUrl,
          })
          .select('id')
          .single();

        contactId = createdContact?.id ?? null;
      }

          if (!contactId) continue;

      // Check or create conversation
      const { data: existingConv } = await db
        .from('conversations')
        .select('id')
        .eq('account_id', accountId)
        .eq('contact_id', contactId)
        .limit(1)
        .maybeSingle();

          if (!existingConv?.id) {
        await db.from('conversations').insert({
          account_id: accountId,
          user_id: ownerUserId,
          contact_id: contactId,
          channel_id: channel.id,
          status: 'open',
          last_message_text: '',
          last_message_at: nowIso,
          unread_count: 0,
        });
          }

          syncedCount++;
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

