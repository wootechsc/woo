import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { AGENT_TEMPLATES } from '@/lib/ai/agent-templates';

/**
 * GET /api/ai/presets
 *
 * Lista os modelos pré-configurados do sistema (24+ templates),
 * presets personalizados salvos pela conta com os canais do WhatsApp e fluxos vinculados,
 * a lista de canais/instâncias do WhatsApp disponíveis e a lista de fluxos ativos.
 */
export async function GET() {
  try {
    const { supabase, accountId } = await requireRole('agent');

    const [presetsRes, channelsRes, flowsRes] = await Promise.all([
      supabase
        .from('ai_agent_presets')
        .select('*, whatsapp_channel:whatsapp_channels!ai_agent_presets_whatsapp_channel_id_fkey(id, name, phone_number_id, provider, connection_state), flow:flows(id, name, status, trigger_type)')
        .eq('account_id', accountId)
        .order('is_favorite', { ascending: false })
        .order('updated_at', { ascending: false }),
      supabase
        .from('whatsapp_channels')
        .select('id, name, phone_number_id, provider, connection_state, ai_agent_id')
        .eq('account_id', accountId)
        .order('created_at', { ascending: true }),
      supabase
        .from('flows')
        .select('id, name, status, trigger_type, description')
        .eq('account_id', accountId)
        .order('name', { ascending: true }),
    ]);

    if (presetsRes.error) {
      console.warn('[presets/route] Error fetching saved presets:', presetsRes.error);
    }
    if (channelsRes.error) {
      console.warn('[presets/route] Error fetching channels:', channelsRes.error);
    }
    if (flowsRes.error) {
      console.warn('[presets/route] Error fetching flows:', flowsRes.error);
    }

    return NextResponse.json({
      builtIn: AGENT_TEMPLATES,
      saved: presetsRes.data || [],
      channels: channelsRes.data || [],
      flows: flowsRes.data || [],
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * POST /api/ai/presets
 *
 * Salva um novo agente na biblioteca de presets da conta e opcionalmente
 * vincula a uma ou mais instâncias do WhatsApp (whatsapp_channels) e a um fluxo.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('admin');

    const body = await request.json().catch(() => ({}));
    const name = String(body?.name || '').trim();
    const niche = String(body?.niche || '').trim();
    const category = body?.category || 'custom';
    const description = body?.description || '';
    const avatarEmoji = body?.avatar_emoji || '🤖';
    const systemPrompt = String(body?.system_prompt || '').trim();
    const companyPitch = body?.company_pitch || '';
    const objectionPlaybook = Array.isArray(body?.objection_playbook) ? body.objection_playbook : [];
    const sampleMessages = Array.isArray(body?.sample_messages) ? body.sample_messages : [];
    const bookingUrl = body?.booking_url || '';

    // Canais e instâncias
    const rawChannelIds = Array.isArray(body?.whatsapp_channel_ids)
      ? body.whatsapp_channel_ids.filter((id: any) => typeof id === 'string' && id.trim())
      : [];
    const rawChannelId = body?.whatsapp_channel_id;
    const singleChannelId = rawChannelId && rawChannelId !== 'all' ? String(rawChannelId).trim() : null;
    const whatsappChannelIds = rawChannelIds.length > 0
      ? rawChannelIds
      : singleChannelId ? [singleChannelId] : [];
    const whatsappChannelId = whatsappChannelIds[0] || null;

    // Fluxo vinculado
    const flowId = body?.flow_id && typeof body.flow_id === 'string' && body.flow_id.trim() ? body.flow_id.trim() : null;

    // Canais omnichannel suportados
    const supportedChannels = Array.isArray(body?.supported_channels) && body.supported_channels.length > 0
      ? body.supported_channels
      : ['whatsapp'];

    // Humanização & Digitando
    const humanDelayEnabled = body?.human_delay_enabled !== undefined ? Boolean(body.human_delay_enabled) : true;
    const typingSpeedWpm = typeof body?.typing_speed_wpm === 'number' ? Math.max(20, Math.min(100, body.typing_speed_wpm)) : 45;

    // Ações autônomas
    const autonomousActions = typeof body?.autonomous_actions === 'object' && body.autonomous_actions !== null
      ? body.autonomous_actions
      : { update_contact: true, move_deal: true, schedule_meeting: true };

    const isActive = body?.is_active !== undefined ? Boolean(body?.is_active) : true;
    const ignoreGroups = body?.ignore_groups !== undefined ? Boolean(body?.ignore_groups) : true;
    const voiceEnabled = Boolean(body?.voice_enabled);
    const voiceProfileId = typeof body?.voice_profile_id === 'string' ? body.voice_profile_id.trim() : null;
    const voiceReplyMode = ['text', 'voice', 'text_and_voice'].includes(body?.voice_reply_mode)
      ? body.voice_reply_mode
      : (voiceEnabled ? 'voice' : 'text');
    const voiceSpeed = typeof body?.voice_speed === 'number' ? body.voice_speed : null;

    if (!name || !systemPrompt) {
      return NextResponse.json(
        { error: 'Nome do agente e Prompt do Sistema são obrigatórios.' },
        { status: 400 },
      );
    }

    const { data: preset, error } = await supabase
      .from('ai_agent_presets')
      .insert({
        account_id: accountId,
        name,
        niche: niche || name,
        category: ['local_business', 'infoproduct', 'custom'].includes(category) ? category : 'custom',
        description,
        avatar_emoji: avatarEmoji,
        system_prompt: systemPrompt,
        company_pitch: companyPitch,
        objection_playbook: objectionPlaybook,
        handoff_rules: {
          min_bant_score: 70,
          auto_offer_meeting: true,
          booking_url: bookingUrl,
        },
        sample_messages: sampleMessages,
        is_favorite: Boolean(body?.is_favorite),
        whatsapp_channel_id: whatsappChannelId,
        whatsapp_channel_ids: whatsappChannelIds,
        flow_id: flowId,
        supported_channels: supportedChannels,
        human_delay_enabled: humanDelayEnabled,
        typing_speed_wpm: typingSpeedWpm,
        autonomous_actions: autonomousActions,
        is_active: isActive,
        ignore_groups: ignoreGroups,
        voice_enabled: voiceEnabled,
        voice_profile_id: voiceProfileId,
        voice_reply_mode: voiceReplyMode,
        voice_speed: voiceSpeed,
      })
      .select('*, whatsapp_channel:whatsapp_channels!ai_agent_presets_whatsapp_channel_id_fkey(id, name, phone_number_id, provider, connection_state), flow:flows(id, name, status, trigger_type)')
      .single();

    if (error) throw error;

    // Sincroniza vínculos nas instâncias selecionadas
    if (preset?.id && whatsappChannelIds.length > 0) {
      await supabase
        .from('whatsapp_channels')
        .update({ ai_agent_id: preset.id, updated_at: new Date().toISOString() })
        .in('id', whatsappChannelIds)
        .eq('account_id', accountId);

      await supabase
        .from('conversations')
        .update({
          assigned_agent_id: null,
          ai_autoreply_disabled: false,
          ai_reply_count: 0,
          ai_handoff_summary: null,
          updated_at: new Date().toISOString(),
        })
        .in('channel_id', whatsappChannelIds)
        .eq('account_id', accountId);
    }

    return NextResponse.json({ preset });
  } catch (err) {
    return toErrorResponse(err);
  }
}
