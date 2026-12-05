import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/ai/presets/[id]/duplicate
 *
 * Duplica um agente existente na biblioteca pessoal, criando uma cópia
 * independente com o nome acrescido de "(Cópia)" e canais desvinculados para evitar conflitos.
 */
export async function POST(_request: Request, { params }: RouteContext) {
  try {
    const { supabase, accountId } = await requireRole('admin');
    const { id } = await params;

    if (!id) {
      return NextResponse.json({ error: 'ID do preset é obrigatório' }, { status: 400 });
    }

    const { data: source, error: fetchErr } = await supabase
      .from('ai_agent_presets')
      .select('*')
      .eq('id', id)
      .eq('account_id', accountId)
      .single();

    if (fetchErr || !source) {
      return NextResponse.json({ error: 'Agente original não encontrado' }, { status: 404 });
    }

    const { data: duplicated, error: insertErr } = await supabase
      .from('ai_agent_presets')
      .insert({
        account_id: accountId,
        name: `${source.name} (Cópia)`,
        niche: source.niche,
        category: source.category,
        description: source.description,
        avatar_emoji: source.avatar_emoji || '🤖',
        system_prompt: source.system_prompt,
        company_pitch: source.company_pitch,
        objection_playbook: source.objection_playbook || [],
        handoff_rules: source.handoff_rules || {},
        sample_messages: source.sample_messages || [],
        whatsapp_channel_id: null,
        whatsapp_channel_ids: [],
        flow_id: source.flow_id,
        supported_channels: source.supported_channels || ['whatsapp'],
        human_delay_enabled: source.human_delay_enabled ?? true,
        typing_speed_wpm: source.typing_speed_wpm || 45,
        autonomous_actions: source.autonomous_actions || { update_contact: true, move_deal: true, schedule_meeting: true },
        is_active: true,
        is_favorite: false,
        ignore_groups: source.ignore_groups ?? true,
        voice_enabled: Boolean(source.voice_enabled),
        voice_profile_id: source.voice_profile_id,
        voice_reply_mode: source.voice_reply_mode || 'text',
        voice_speed: source.voice_speed,
      })
      .select('*, flow:flows(id, name, status, trigger_type)')
      .single();

    if (insertErr) throw insertErr;

    return NextResponse.json({ preset: duplicated }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
