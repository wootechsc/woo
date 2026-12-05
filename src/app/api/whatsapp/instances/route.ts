import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { wahaSessions, chatId, type WahaSessionStatus } from '@/lib/whatsapp/providers/waha-provider';
import { toConnectionState } from '@/lib/whatsapp/providers/waha-connection-state';
import { checkAccountQuota } from '@/lib/platform/plan-quotas';

function admin() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

async function identity() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await admin()
    .from('profiles')
    .select('account_id, account_role')
    .or(`id.eq.${user.id},user_id.eq.${user.id}`)
    .maybeSingle();
  return data?.account_id
    ? {
        user,
        accountId: data.account_id,
        role: (data.account_role as string) || 'admin',
      }
    : null;
}

function sessionName(accountId: string, displayName?: string) {
  const acctSlug = accountId.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 12);
  const nameSlug = (displayName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
  const rand = crypto.randomUUID().slice(0, 8);
  return nameSlug
    ? `account_${acctSlug}_${nameSlug}_${rand}`
    : `account_${acctSlug}_${rand}`;
}

const isMissingSession = (error: unknown) =>
  Boolean(
    error &&
      typeof error === 'object' &&
      'status' in error &&
      (error as { status?: number }).status === 404
  );

const isAlreadyStateError = (error: unknown) =>
  Boolean(
    error &&
      typeof error === 'object' &&
      'status' in error &&
      (error as { status?: number }).status === 422
  );

async function fetchQrDataUrl(name: string): Promise<string | null> {
  const qrFetcher =
    typeof wahaSessions.qr === 'function'
      ? () => wahaSessions.qr(name)
      : () => wahaSessions.screenshot(name);
  const screenshot = await qrFetcher().catch(() => null);
  if (!screenshot?.data) return null;
  return screenshot.data.startsWith('data:')
    ? screenshot.data
    : `data:${screenshot.mimetype || 'image/png'};base64,${screenshot.data}`;
}

async function fetchInstanceProfilePicture(
  sessionName: string,
  meId?: string | null,
  phone?: string | null
): Promise<string | null> {
  if (typeof wahaSessions.getProfilePicture !== 'function') return null;
  const candidates = Array.from(
    new Set(
      [
        phone ? chatId(phone) : null,
        meId && !meId.endsWith('@lid') ? chatId(meId) : null,
        meId || null,
      ].filter((v): v is string => Boolean(v))
    )
  );
  for (const target of candidates) {
    const res = await wahaSessions
      .getProfilePicture(sessionName, target)
      .catch(() => null);
    if (res?.profilePictureURL) {
      const fileMatch = res.profilePictureURL.match(/\/api\/files\/(.+)$/);
      return fileMatch
        ? `/api/whatsapp/media/waha/${fileMatch[1]}`
        : res.profilePictureURL;
    }
  }
  return null;
}

function expectedWahaWebhookUrl() {
  const raw =
    process.env.WAHA_WEBHOOK_URL ||
    `${(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/+$/, '')}/api/whatsapp/webhooks/waha`;
  try {
    const url = new URL(raw);
    url.searchParams.delete('secret');
    return url.toString();
  } catch {
    return raw;
  }
}

function needsWebhookSync(status?: WahaSessionStatus | null): boolean {
  if (!status?.config) return false;
  if (status.config.ignore?.groups === true) return true;
  const webhooks = status.config.webhooks;
  if (!Array.isArray(webhooks) || webhooks.length === 0) return true;
  const expectedUrl = expectedWahaWebhookUrl().replace(/\/+$/, '');
  return !webhooks.some((wh) => {
    const urlMatches = typeof wh?.url === 'string' && wh.url.replace(/\/+$/, '') === expectedUrl;
    const events = Array.isArray(wh?.events) ? wh.events : [];
    return urlMatches && events.includes('message') && events.includes('message.any');
  });
}

async function readInstance(name: string) {
  try {
    const status = await wahaSessions.status(name);
    if (
      toConnectionState(status.status) === 'connected' &&
      needsWebhookSync(status) &&
      typeof wahaSessions.update === 'function'
    ) {
      await wahaSessions.update(name).catch(() => null);
    }
    let qrCode: string | null = null;
    if (String(status.status).toUpperCase().includes('SCAN')) {
      qrCode = await fetchQrDataUrl(name);
    }
    return {
      status: status.status,
      qrCode,
      me: status.me ?? null,
    };
  } catch (error) {
    if (isMissingSession(error)) {
      return { status: 'disconnected', qrCode: null, me: null };
    }
    throw error;
  }
}

export async function GET() {
  const current = await identity();
  if (!current) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const db = admin();
    const { data: channels, error } = await db
      .from('whatsapp_channels')
      .select(
        'id,name,phone_number_id,waba_id,connection_state,last_error,created_at,updated_at,human_fallback_user_id,onboarding_completed,business_hours_enabled,business_hours,ai_agent_id,ignore_groups,import_from,import_to'
      )
      .eq('account_id', current.accountId)
      .eq('provider', 'waha')
      .order('created_at', { ascending: true });
    if (error) throw error;

    const instances = await Promise.all(
      (channels ?? []).map(async (channel) => {
        if (!channel.phone_number_id) {
          return {
            ...channel,
            sessionId: null,
            status: 'disconnected',
            qrCode: null,
            profilePictureUrl: null,
          };
        }
        let live: {
          status: string;
          qrCode: string | null;
          me?: { id?: string; pushName?: string } | null;
        };
        try {
          live = await readInstance(channel.phone_number_id);
          const derivedState = toConnectionState(live.status);
          const mePhone =
            live.me?.id && !live.me.id.endsWith('@lid')
              ? live.me.id.split('@')[0].split(':')[0].replace(/\D/g, '')
              : null;
          if (
            derivedState !== channel.connection_state ||
            (mePhone && mePhone !== channel.waba_id)
          ) {
            await db
              .from('whatsapp_channels')
              .update({
                connection_state: derivedState,
                ...(mePhone ? { waba_id: mePhone } : {}),
                last_error:
                  derivedState === 'connected' ? null : channel.last_error,
                updated_at: new Date().toISOString(),
              })
              .eq('id', channel.id);
            channel.connection_state = derivedState;
            if (mePhone) channel.waba_id = mePhone;
          }
        } catch {
          live = {
            status: channel.connection_state,
            qrCode: null,
            me: null,
          };
        }
        const connectedPhone =
          (live.me?.id && !live.me.id.endsWith('@lid')
            ? live.me.id.split('@')[0].split(':')[0].replace(/\D/g, '')
            : null) ||
          channel.waba_id ||
          null;
        const isConnected = toConnectionState(live.status) === 'connected';
        const profilePictureUrl = isConnected
          ? await fetchInstanceProfilePicture(
              channel.phone_number_id,
              live.me?.id,
              connectedPhone
            )
          : null;
        return {
          ...channel,
          sessionId: channel.phone_number_id,
          connectedPhone,
          profilePictureUrl,
          status: live.status,
          qrCode: live.qrCode,
          me: live.me ?? null,
        };
      })
    );
    return NextResponse.json({ success: true, instances });
  } catch (error) {
    logWahaError('list-sessions', error);
    return NextResponse.json(
      {
        success: false,
        instances: [],
        status: 'offline',
        error: error instanceof Error ? error.message : 'WooChat API indisponível',
      },
      { status: 503 }
    );
  }
}

function safeWahaBody(body: string) {
  return body
    .replace(
      /("?(?:api[_-]?key|token|secret|password|authorization|access[_-]?token)"?\s*[:=]\s*)[^,}\s]+/gi,
      '$1[REDACTED]'
    )
    .replace(
      /([?&](?:api[_-]?key|token|secret|password|authorization|access[_-]?token)=)[^&\s]+/gi,
      '$1[REDACTED]'
    );
}

function logWahaError(operation: string, error: unknown) {
  if (error && typeof error === 'object' && 'status' in error) {
    const e = error as { status?: unknown; body?: unknown; message?: unknown };
    console.error('[WAHA] operation failed', {
      operation,
      status: e.status,
      body: safeWahaBody(String(e.body ?? e.message ?? '')),
    });
    return;
  }
  console.error('[WAHA] operation failed', {
    operation,
    error: error instanceof Error ? error.message : String(error),
  });
}

export async function POST(request: NextRequest) {
  const current = await identity();
  if (!current) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (current.role === 'viewer') {
    return NextResponse.json(
      { success: false, error: 'Apenas administradores e operadores podem criar instâncias do WhatsApp.' },
      { status: 403 }
    );
  }
  const body = await request.json().catch(() => ({}));
  const displayName =
    typeof body?.name === 'string' ? body.name.trim().slice(0, 80) : '';
  if (!displayName) {
    return NextResponse.json(
      { success: false, error: 'Informe um nome para a instância.' },
      { status: 400 }
    );
  }

  const db = admin();

  // Prevent duplicate instance names inside the same account so each named
  // instance stays clearly separated.
  const { data: existingChannels } = await db
    .from('whatsapp_channels')
    .select('id,name')
    .eq('account_id', current.accountId)
    .eq('provider', 'waha');

  const duplicate = (existingChannels ?? []).some(
    (ch) => ch.name?.trim().toLowerCase() === displayName.toLowerCase()
  );
  if (duplicate) {
    return NextResponse.json(
      {
        success: false,
        error: `Já existe uma instância chamada "${displayName}" nesta conta. Escolha um nome diferente para identificá-la separadamente.`,
      },
      { status: 409 }
    );
  }

  const quota = await checkAccountQuota(current.accountId, 'channels', 1);
  if (!quota.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: `Limite do seu plano atingido (${quota.current}/${quota.limit} instâncias). Faça upgrade para continuar.`,
        quota,
      },
      { status: 409 }
    );
  }

  const name = sessionName(current.accountId, displayName);
  try {
    await wahaSessions.create(name);
    await wahaSessions.start(name);
    const live = await readInstance(name);
    const derivedState = toConnectionState(live.status);
    const { data: channel, error } = await db
      .from('whatsapp_channels')
      .insert({
        account_id: current.accountId,
        user_id: current.user.id,
        provider: 'waha',
        name: displayName,
        phone_number_id: name,
        connection_state: derivedState,
        updated_at: new Date().toISOString(),
      })
      .select(
        'id,name,phone_number_id,connection_state,created_at,updated_at'
      )
      .single();
    if (error) throw error;
    return NextResponse.json({
      success: true,
      instance: {
        ...channel,
        sessionId: name,
        status: live.status,
        qrCode: live.qrCode,
        me: live.me ?? null,
      },
    });
  } catch (error) {
    logWahaError('create-or-start-session', error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Unable to start WAHA session',
      },
      { status: 502 }
    );
  }
}

export async function PUT(request: NextRequest) {
  const current = await identity();
  if (!current) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (current.role === 'viewer') {
    return NextResponse.json(
      { success: false, error: 'Apenas administradores e operadores podem modificar instâncias do WhatsApp.' },
      { status: 403 }
    );
  }
  const body = await request.json().catch(() => ({}));
  const action = body?.action === 'disconnect' ? 'disconnect' : 'reconnect';
  const id = typeof body?.id === 'string' ? body.id : null;
  const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : null;

  const db = admin();

  if (body?.action === 'set_import_period') {
    const channelId = typeof body?.id === 'string' ? body.id : null;
    const from = body?.importFrom ? new Date(String(body.importFrom)) : null;
    const to = body?.importTo ? new Date(String(body.importTo)) : null;
    if (!channelId || (from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
      return NextResponse.json({ success: false, error: 'Informe um período válido.' }, { status: 400 });
    }
    if (from && to && from > to) return NextResponse.json({ success: false, error: 'A data inicial deve ser anterior à data final.' }, { status: 400 });
    const { data: updated, error } = await db.from('whatsapp_channels').update({ import_from: from?.toISOString() ?? null, import_to: to?.toISOString() ?? null, updated_at: new Date().toISOString() }).eq('id', channelId).eq('account_id', current.accountId).select('id,import_from,import_to').maybeSingle();
    if (error || !updated) return NextResponse.json({ success: false, error: 'Não foi possível salvar o período.' }, { status: 500 });
    return NextResponse.json({ success: true, instance: updated });
  }

  if (body?.action === 'complete_onboarding') {
    const channelId = typeof body?.id === 'string' ? body.id : null;
    const humanFallbackUserId = typeof body?.humanFallbackUserId === 'string'
      ? body.humanFallbackUserId
      : null;
    if (!channelId || !humanFallbackUserId) {
      return NextResponse.json(
        { success: false, error: 'Vincule pelo menos um atendente humano para continuar.' },
        { status: 400 }
      );
    }
    const { data: member } = await db
      .from('profiles')
      .select('user_id')
      .eq('account_id', current.accountId)
      .eq('user_id', humanFallbackUserId)
      .maybeSingle();
    if (!member) {
      return NextResponse.json(
        { success: false, error: 'O atendente selecionado não pertence a esta conta.' },
        { status: 400 }
      );
    }
    const businessHours = body?.businessHours && typeof body.businessHours === 'object'
      ? body.businessHours
      : { timezone: 'America/Sao_Paulo', days: [1, 2, 3, 4, 5], start: '08:00', end: '18:00' };
    let selectedAgentId: string | null = null;
    if (typeof body?.agentId === 'string' && body.agentId) {
      const { data: agent } = await db
        .from('ai_agent_presets')
        .select('id')
        .eq('id', body.agentId)
        .eq('account_id', current.accountId)
        .maybeSingle();
      if (!agent) {
        return NextResponse.json({ success: false, error: 'O agente selecionado não pertence a esta conta.' }, { status: 400 });
      }
      selectedAgentId = agent.id;
    }
    const ignoreGroups =
      body?.ignoreGroups !== undefined ? Boolean(body.ignoreGroups) : true;
    const { data: updated, error } = await db
      .from('whatsapp_channels')
      .update({
        human_fallback_user_id: humanFallbackUserId,
        onboarding_completed: true,
        business_hours_enabled: Boolean(body?.businessHoursEnabled),
        business_hours: businessHours,
        ai_agent_id: selectedAgentId,
        ignore_groups: ignoreGroups,
        updated_at: new Date().toISOString(),
      })
      .eq('id', channelId)
      .eq('account_id', current.accountId)
      .select('id,human_fallback_user_id,onboarding_completed,business_hours_enabled,business_hours,ai_agent_id,ignore_groups')
      .maybeSingle();
    if (error || !updated) {
      return NextResponse.json({ success: false, error: 'Não foi possível salvar o onboarding da instância.' }, { status: 500 });
    }
    if (selectedAgentId) {
      await db
        .from('conversations')
        .update({
          assigned_agent_id: null,
          ai_autoreply_disabled: false,
          ai_reply_count: 0,
          ai_handoff_summary: null,
          updated_at: new Date().toISOString(),
        })
        .eq('channel_id', channelId)
        .eq('account_id', current.accountId);
    }
    return NextResponse.json({ success: true, instance: updated });
  }

  if (body?.action === 'update_settings') {
    const channelId = typeof body?.id === 'string' ? body.id : null;
    if (!channelId) {
      return NextResponse.json(
        { success: false, error: 'Instância não informada.' },
        { status: 400 }
      );
    }

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if ('humanFallbackUserId' in body) {
      const humanFallbackUserId =
        typeof body.humanFallbackUserId === 'string' && body.humanFallbackUserId.trim()
          ? body.humanFallbackUserId.trim()
          : null;
      if (humanFallbackUserId) {
        const { data: member } = await db
          .from('profiles')
          .select('user_id')
          .eq('account_id', current.accountId)
          .eq('user_id', humanFallbackUserId)
          .maybeSingle();
        if (!member) {
          return NextResponse.json(
            { success: false, error: 'O atendente selecionado não pertence a esta conta.' },
            { status: 400 }
          );
        }
      }
      updates.human_fallback_user_id = humanFallbackUserId;
    }

    let selectedAgentId: string | null | undefined = undefined;
    if ('agentId' in body) {
      if (typeof body.agentId === 'string' && body.agentId.trim()) {
        const { data: agent } = await db
          .from('ai_agent_presets')
          .select('id')
          .eq('id', body.agentId.trim())
          .eq('account_id', current.accountId)
          .maybeSingle();
        if (!agent) {
          return NextResponse.json(
            { success: false, error: 'O agente selecionado não pertence a esta conta.' },
            { status: 400 }
          );
        }
        selectedAgentId = agent.id;
      } else {
        selectedAgentId = null;
      }
      updates.ai_agent_id = selectedAgentId;
    }

    if ('ignoreGroups' in body) {
      updates.ignore_groups = Boolean(body.ignoreGroups);
    }

    if ('businessHoursEnabled' in body) {
      updates.business_hours_enabled = Boolean(body.businessHoursEnabled);
    }

    const { data: updated, error } = await db
      .from('whatsapp_channels')
      .update(updates)
      .eq('id', channelId)
      .eq('account_id', current.accountId)
      .select('id,human_fallback_user_id,onboarding_completed,business_hours_enabled,business_hours,ai_agent_id,ignore_groups')
      .maybeSingle();

    if (error || !updated) {
      return NextResponse.json(
        { success: false, error: 'Não foi possível atualizar as configurações da instância.' },
        { status: 500 }
      );
    }

    if (selectedAgentId) {
      await db
        .from('conversations')
        .update({
          assigned_agent_id: null,
          ai_autoreply_disabled: false,
          ai_reply_count: 0,
          ai_handoff_summary: null,
          updated_at: new Date().toISOString(),
        })
        .eq('channel_id', channelId)
        .eq('account_id', current.accountId);
    }

    return NextResponse.json({ success: true, instance: updated });
  }
  let query = db
    .from('whatsapp_channels')
    .select('id,name,phone_number_id,connection_state,import_from,import_to')
    .eq('account_id', current.accountId)
    .eq('provider', 'waha');
  if (id) query = query.eq('id', id);
  else if (sessionId) query = query.eq('phone_number_id', sessionId);
  else {
    return NextResponse.json(
      { success: false, error: 'Instância não informada.' },
      { status: 400 }
    );
  }

  const { data: channel } = await query.maybeSingle();
  if (!channel?.phone_number_id) {
    return NextResponse.json(
      { success: false, error: 'Instância não encontrada.' },
      { status: 404 }
    );
  }

  try {
    if (action === 'disconnect') {
      try {
        await wahaSessions.stop(channel.phone_number_id);
      } catch (stopErr) {
        if (!isMissingSession(stopErr) && !isAlreadyStateError(stopErr)) {
          throw stopErr;
        }
      }
      await db
        .from('whatsapp_channels')
        .update({
          connection_state: 'disconnected',
          updated_at: new Date().toISOString(),
        })
        .eq('id', channel.id);
      return NextResponse.json({
        success: true,
        status: 'disconnected',
        sessionId: channel.phone_number_id,
      });
    }

    try {
      if (typeof wahaSessions.update === 'function') {
        await wahaSessions.update(channel.phone_number_id);
      }
    } catch (updateErr) {
      // Older WAHA builds may not expose the session update endpoint. Starting
      // the session remains a valid fallback for those deployments.
      console.warn('[WhatsApp] Could not refresh WAHA webhook configuration:', updateErr);
    }

    try {
      await wahaSessions.start(channel.phone_number_id);
    } catch (startErr) {
      if (isMissingSession(startErr)) {
        await wahaSessions.create(channel.phone_number_id);
        await wahaSessions.start(channel.phone_number_id);
      } else if (!isAlreadyStateError(startErr)) {
        throw startErr;
      }
    }

    const live = await readInstance(channel.phone_number_id);
    const derivedState = toConnectionState(live.status);
    await db
      .from('whatsapp_channels')
      .update({
        connection_state: derivedState,
        last_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', channel.id);
    return NextResponse.json({
      success: true,
      instance: {
        ...channel,
        connection_state: derivedState,
        sessionId: channel.phone_number_id,
        status: live.status,
        qrCode: live.qrCode,
        me: live.me ?? null,
      },
    });
  } catch (error) {
    logWahaError(`${action}-session`, error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : `Unable to ${action} WAHA session`,
      },
      { status: 502 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const current = await identity();
  if (!current) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (current.role === 'viewer' || current.role === 'agent') {
    return NextResponse.json(
      { success: false, error: 'Apenas administradores podem excluir instâncias do WhatsApp.' },
      { status: 403 }
    );
  }
  const id = new URL(request.url).searchParams.get('id');
  const sessionId = new URL(request.url).searchParams.get('sessionId');
  const db = admin();
  let query = db
    .from('whatsapp_channels')
    .select('id,phone_number_id')
    .eq('account_id', current.accountId)
    .eq('provider', 'waha');
  if (id) query = query.eq('id', id);
  else if (sessionId) query = query.eq('phone_number_id', sessionId);
  const { data: channel } = await query.maybeSingle();
  if (!channel?.phone_number_id) return NextResponse.json({ success: true });
  await wahaSessions.logout(channel.phone_number_id).catch(() => null);
  await wahaSessions.stop(channel.phone_number_id).catch(() => null);
  if (typeof wahaSessions.delete === 'function') {
    await wahaSessions.delete(channel.phone_number_id).catch(() => null);
  }
  await db
    .from('whatsapp_channels')
    .delete()
    .eq('id', channel.id)
    .eq('account_id', current.accountId);
  return NextResponse.json({
    success: true,
    sessionId: channel.phone_number_id,
  });
}
