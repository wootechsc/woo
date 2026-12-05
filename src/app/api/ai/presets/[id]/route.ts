import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';

type RouteContext = { params: Promise<{ id: string }> };

/**
 * PATCH /api/ai/presets/[id]
 *
 * Atualiza um agente existente (nome, instância vinculada, status ativo, prompt, etc).
 */
export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    const { supabase, accountId } = await requireRole('admin');
    const { id } = await params;

    if (!id) {
      return NextResponse.json({ error: 'ID do preset é obrigatório' }, { status: 400 });
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (typeof body.name === 'string' && body.name.trim()) {
      updates.name = body.name.trim();
    }
    if (typeof body.niche === 'string') {
      updates.niche = body.niche.trim();
    }
    if (typeof body.description === 'string') {
      updates.description = body.description;
    }
    if (typeof body.avatar_emoji === 'string') {
      updates.avatar_emoji = body.avatar_emoji;
    }
    if (typeof body.system_prompt === 'string' && body.system_prompt.trim()) {
      updates.system_prompt = body.system_prompt.trim();
    }
    if (body.company_pitch !== undefined) {
      updates.company_pitch = body.company_pitch;
    }
    if (Array.isArray(body.objection_playbook)) {
      updates.objection_playbook = body.objection_playbook;
    }
    if (typeof body.is_active === 'boolean') {
      updates.is_active = body.is_active;
    }
    if (typeof body.ignore_groups === 'boolean') {
      updates.ignore_groups = body.ignore_groups;
    }
    if (typeof body.is_favorite === 'boolean') {
      updates.is_favorite = body.is_favorite;
    }

    // Gerenciamento de instâncias vinculadas
    let nextChannelIds: string[] | undefined = undefined;
    if ('whatsapp_channel_ids' in body && Array.isArray(body.whatsapp_channel_ids)) {
      nextChannelIds = body.whatsapp_channel_ids.filter((chId): chId is string => typeof chId === 'string' && chId.trim().length > 0);
      updates.whatsapp_channel_ids = nextChannelIds;
      updates.whatsapp_channel_id = (nextChannelIds && nextChannelIds[0]) || null;
    } else if ('whatsapp_channel_id' in body) {
      const raw = body.whatsapp_channel_id;
      const single = raw && raw !== 'all' ? String(raw).trim() : null;
      updates.whatsapp_channel_id = single;
      nextChannelIds = single ? [single] : [];
      updates.whatsapp_channel_ids = nextChannelIds;
    }

    // Fluxo vinculado
    if ('flow_id' in body) {
      updates.flow_id = body.flow_id && typeof body.flow_id === 'string' && body.flow_id.trim() ? body.flow_id.trim() : null;
    }

    // Canais omnichannel suportados
    if ('supported_channels' in body && Array.isArray(body.supported_channels)) {
      updates.supported_channels = body.supported_channels;
    }

    // Humanização & Digitando
    if ('human_delay_enabled' in body) {
      updates.human_delay_enabled = Boolean(body.human_delay_enabled);
    }
    if ('typing_speed_wpm' in body && typeof body.typing_speed_wpm === 'number') {
      updates.typing_speed_wpm = Math.max(20, Math.min(100, body.typing_speed_wpm));
    }

    // Ações autônomas
    if ('autonomous_actions' in body && typeof body.autonomous_actions === 'object' && body.autonomous_actions !== null) {
      updates.autonomous_actions = body.autonomous_actions;
    }

    for (const key of ['voice_enabled', 'voice_profile_id', 'voice_reply_mode', 'voice_speed'] as const) {
      if (key in body) updates[key] = body[key];
    }

    // Booking URL inside handoff_rules
    if (body.booking_url !== undefined) {
      const { data: existingPreset } = await supabase
        .from('ai_agent_presets')
        .select('handoff_rules')
        .eq('id', id)
        .eq('account_id', accountId)
        .maybeSingle();

      const existingRules = (existingPreset?.handoff_rules as Record<string, unknown>) || {};
      updates.handoff_rules = {
        ...existingRules,
        booking_url: body.booking_url,
      };
    }

    const { data: updated, error } = await supabase
      .from('ai_agent_presets')
      .update(updates)
      .eq('id', id)
      .eq('account_id', accountId)
      .select('*, whatsapp_channel:whatsapp_channels!ai_agent_presets_whatsapp_channel_id_fkey(id, name, phone_number_id, provider, connection_state), flow:flows(id, name, status, trigger_type)')
      .single();

    if (error) throw error;

    // Sincroniza vínculos nas instâncias caso tenham sido alteradas
    if (nextChannelIds !== undefined) {
      // 1. Remove instâncias anteriores apontadas para este agente
      await supabase
        .from('whatsapp_channels')
        .update({ ai_agent_id: null, updated_at: new Date().toISOString() })
        .eq('account_id', accountId)
        .eq('ai_agent_id', id);

      // 2. Se instâncias foram selecionadas, aponta para este agente
      if (nextChannelIds.length > 0) {
        await supabase
          .from('whatsapp_channels')
          .update({ ai_agent_id: id, updated_at: new Date().toISOString() })
          .in('id', nextChannelIds)
          .eq('account_id', accountId);

        // A channel-bound AI owns new conversations. Release the default
        // human assignment so the auto-reply eligibility gate can run.
        await supabase
          .from('conversations')
          .update({
            assigned_agent_id: null,
            ai_autoreply_disabled: false,
            ai_reply_count: 0,
            ai_handoff_summary: null,
            updated_at: new Date().toISOString(),
          })
          .in('channel_id', nextChannelIds)
          .eq('account_id', accountId);
      }
    }

    return NextResponse.json({ preset: updated });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * DELETE /api/ai/presets/[id]
 *
 * Remove um preset salvo pela conta e desvincula canais que apontavam para ele.
 */
export async function DELETE(
  _request: Request,
  { params }: RouteContext,
) {
  try {
    const { supabase, accountId } = await requireRole('admin');
    const { id } = await params;

    if (!id) {
      return NextResponse.json({ error: 'ID do preset é obrigatório' }, { status: 400 });
    }

    // Desvincula instâncias do WhatsApp antes de deletar
    await supabase
      .from('whatsapp_channels')
      .update({ ai_agent_id: null, updated_at: new Date().toISOString() })
      .eq('account_id', accountId)
      .eq('ai_agent_id', id);

    const { error } = await supabase
      .from('ai_agent_presets')
      .delete()
      .eq('id', id)
      .eq('account_id', accountId);

    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
