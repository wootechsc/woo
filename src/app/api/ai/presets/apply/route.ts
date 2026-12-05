import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { getTemplateById } from '@/lib/ai/agent-templates';

/**
 * POST /api/ai/presets/apply
 *
 * Aplica um modelo ou preset de agente diretamente nas configurações ativas da conta:
 * 1. Salva/atualiza em ai_agent_presets com o nome personalizado e instância vinculada
 * 2. Se vinculado a uma instância específica, atualiza whatsapp_channels.ai_agent_id
 * 3. Garante ai_configs ativo (system_prompt, is_active: true, auto_reply_enabled: true)
 * 4. Atualiza/upsert em sdr_configurations (agent_name, company_pitch, objection_playbook, is_active: true)
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

export async function POST(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('admin');

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const templateId = typeof body.templateId === 'string' ? body.templateId : null;
    const presetId = typeof body.presetId === 'string' ? body.presetId : null;
    const customAgent = isRecord(body.customAgent) ? body.customAgent : null;

    // Campos personalizáveis passados pelo usuário ao aplicar/ativar
    const customName = typeof body?.name === 'string' && body.name.trim() ? body.name.trim() : null;
    const rawChannelIds = Array.isArray(body?.whatsapp_channel_ids)
      ? body.whatsapp_channel_ids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [];
    const rawChannelId = body?.whatsapp_channel_id;
    const singleChannelId = rawChannelId && rawChannelId !== 'all' ? String(rawChannelId).trim() : null;
    const whatsappChannelIds = rawChannelIds.length > 0
      ? rawChannelIds
      : singleChannelId ? [singleChannelId] : [];
    const whatsappChannelId = whatsappChannelIds[0] || null;

    const flowId = body?.flow_id && typeof body.flow_id === 'string' && body.flow_id.trim() ? body.flow_id.trim() : null;
    const supportedChannels = Array.isArray(body?.supported_channels) && body.supported_channels.length > 0
      ? body.supported_channels
      : ['whatsapp'];
    const humanDelayEnabled = body?.human_delay_enabled !== undefined ? Boolean(body.human_delay_enabled) : true;
    const typingSpeedWpm = typeof body?.typing_speed_wpm === 'number' ? Math.max(20, Math.min(100, body.typing_speed_wpm)) : 45;
    const autonomousActions = typeof body?.autonomous_actions === 'object' && body.autonomous_actions !== null
      ? body.autonomous_actions
      : { update_contact: true, move_deal: true, schedule_meeting: true };

    const customPitch = typeof body?.companyPitch === 'string' ? body.companyPitch.trim() : null;
    const customBookingUrl = typeof body?.bookingUrl === 'string' ? body.bookingUrl.trim() : null;
    const voiceEnabled = Boolean(body?.voice_enabled);
    const ignoreGroups = body?.ignore_groups !== undefined ? Boolean(body.ignore_groups) : true;
    const voiceProfileId = typeof body?.voice_profile_id === 'string' ? body.voice_profile_id.trim() : null;
    const voiceReplyModeRaw = asString(body.voice_reply_mode);
    const voiceReplyMode = ['text', 'voice', 'text_and_voice'].includes(voiceReplyModeRaw)
      ? voiceReplyModeRaw
      : (voiceEnabled ? 'voice' : 'text');
    const voiceSpeed = typeof body?.voice_speed === 'number' ? body.voice_speed : null;

    let targetAgent: {
      name: string;
      niche?: string;
      category?: string;
      avatarEmoji?: string;
      description?: string;
      systemPrompt: string;
      companyPitch?: string;
      objectionPlaybook?: Array<{ objection: string; response: string }>;
      bookingUrl?: string;
      sampleMessages?: string[];
      presetId?: string;
    } | null = null;

    if (templateId) {
      const t = getTemplateById(templateId);
      if (t) {
        targetAgent = {
          name: customName || t.name,
          niche: t.niche,
          category: t.category,
          avatarEmoji: t.icon,
          description: t.description,
          systemPrompt: t.systemPrompt,
          companyPitch: customPitch || t.companyPitch,
          objectionPlaybook: t.objectionPlaybook,
          bookingUrl: customBookingUrl || t.bookingUrlPlaceholder || '',
          sampleMessages: t.suggestedQuestions,
        };
      }
    } else if (presetId) {
      const { data: p } = await supabase
        .from('ai_agent_presets')
        .select('*')
        .eq('id', presetId)
        .eq('account_id', accountId)
        .maybeSingle();

      if (p) {
        targetAgent = {
          presetId: p.id,
          name: customName || p.name,
          niche: p.niche,
          category: p.category,
          avatarEmoji: p.avatar_emoji,
          description: p.description,
          systemPrompt: p.system_prompt,
          companyPitch: customPitch || p.company_pitch,
          objectionPlaybook: p.objection_playbook || [],
          bookingUrl: customBookingUrl || p.handoff_rules?.booking_url || '',
          sampleMessages: p.sample_messages || [],
        };
      }
    } else if (customAgent) {
      targetAgent = {
        name: customName || asString(customAgent.agent_name || customAgent.name, 'Agente de IA'),
        niche: asString(customAgent.niche, 'Personalizado'),
        category: asString(customAgent.category, 'custom'),
        avatarEmoji: asString(customAgent.avatar_emoji, '🤖'),
        description: asString(customAgent.description || customAgent.company_pitch).slice(0, 150),
        systemPrompt: asString(customAgent.system_prompt || customAgent.systemPrompt),
        companyPitch: customPitch || asString(customAgent.company_pitch || customAgent.companyPitch),
        objectionPlaybook: (customAgent.objection_playbook || customAgent.objectionPlaybook || []) as Array<{ objection: string; response: string }>,
        bookingUrl: customBookingUrl || asString(customAgent.booking_url),
        sampleMessages: (customAgent.suggested_questions || customAgent.sample_messages || []) as string[],
      };
    }

    if (!targetAgent || !targetAgent.systemPrompt) {
      return NextResponse.json(
        { error: 'Não foi possível encontrar a configuração do agente para aplicar.' },
        { status: 400 },
      );
    }

    // 1. Salvar ou atualizar na biblioteca de agentes da conta (ai_agent_presets)
    let savedPresetId: string | null = targetAgent.presetId || null;

    if (savedPresetId) {
      // Atualiza o preset existente
      await supabase
        .from('ai_agent_presets')
        .update({
          name: targetAgent.name,
          company_pitch: targetAgent.companyPitch,
          whatsapp_channel_id: whatsappChannelId,
          whatsapp_channel_ids: whatsappChannelIds,
          flow_id: flowId,
          supported_channels: supportedChannels,
          human_delay_enabled: humanDelayEnabled,
          typing_speed_wpm: typingSpeedWpm,
          autonomous_actions: autonomousActions,
          is_active: true,
          ignore_groups: ignoreGroups,
          voice_enabled: voiceEnabled,
          voice_profile_id: voiceProfileId,
          voice_reply_mode: voiceReplyMode,
          voice_speed: voiceSpeed,
          updated_at: new Date().toISOString(),
          ...(customBookingUrl !== null
            ? {
                handoff_rules: {
                  min_bant_score: 70,
                  auto_offer_meeting: true,
                  booking_url: customBookingUrl,
                },
              }
            : {}),
        })
        .eq('id', savedPresetId)
        .eq('account_id', accountId);
    } else {
      // Insere um novo preset a partir do modelo ou agente customizado
      const { data: newPreset, error: insertErr } = await supabase
        .from('ai_agent_presets')
        .insert({
          account_id: accountId,
          name: targetAgent.name,
          niche: targetAgent.niche || targetAgent.name,
          category: ['local_business', 'infoproduct', 'custom'].includes(targetAgent.category || '')
            ? targetAgent.category
            : 'custom',
          description: targetAgent.description || '',
          avatar_emoji: targetAgent.avatarEmoji || '🤖',
          system_prompt: targetAgent.systemPrompt,
          company_pitch: targetAgent.companyPitch || '',
          objection_playbook: targetAgent.objectionPlaybook || [],
          handoff_rules: {
            min_bant_score: 70,
            auto_offer_meeting: true,
            booking_url: targetAgent.bookingUrl || '',
          },
          sample_messages: targetAgent.sampleMessages || [],
          whatsapp_channel_id: whatsappChannelId,
          whatsapp_channel_ids: whatsappChannelIds,
          flow_id: flowId,
          supported_channels: supportedChannels,
          human_delay_enabled: humanDelayEnabled,
          typing_speed_wpm: typingSpeedWpm,
          autonomous_actions: autonomousActions,
          is_active: true,
          ignore_groups: ignoreGroups,
          voice_enabled: voiceEnabled,
          voice_profile_id: voiceProfileId,
          voice_reply_mode: voiceReplyMode,
          voice_speed: voiceSpeed,
        })
        .select('id')
        .single();

      if (!insertErr && newPreset?.id) {
        savedPresetId = newPreset.id;
      }
    }

    // 2. Mantém os vínculos com canais/instâncias sincronizados
    if (savedPresetId) {
      // Limpa instâncias anteriores apontadas para este agente
      await supabase
        .from('whatsapp_channels')
        .update({ ai_agent_id: null, updated_at: new Date().toISOString() })
        .eq('account_id', accountId)
        .eq('ai_agent_id', savedPresetId);

      // Associa as novas instâncias selecionadas
      if (whatsappChannelIds.length > 0) {
        await supabase
          .from('whatsapp_channels')
          .update({
            ai_agent_id: savedPresetId,
            updated_at: new Date().toISOString(),
          })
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
    }

    // 3. Atualizar ai_configs da conta para garantir que auto-reply esteja ativo
    const { data: existingAiConfig } = await supabase
      .from('ai_configs')
      .select('id, provider')
      .eq('account_id', accountId)
      .maybeSingle();

    if (existingAiConfig) {
      await supabase
        .from('ai_configs')
        .update({
          system_prompt: targetAgent.systemPrompt,
          is_active: true,
          auto_reply_enabled: true,
          updated_at: new Date().toISOString(),
        })
        .eq('account_id', accountId);
    } else {
      await supabase.from('ai_configs').insert({
        account_id: accountId,
        provider: 'freellm',
        model: 'auto',
        system_prompt: targetAgent.systemPrompt,
        is_active: true,
        auto_reply_enabled: true,
        use_platform_credits: true,
      });
    }

    // 4. Atualizar ou inserir em sdr_configurations (fallback global)
    const { data: existingSdr } = await supabase
      .from('sdr_configurations')
      .select('id, handoff_rules')
      .eq('account_id', accountId)
      .maybeSingle();

    const existingHandoff = (existingSdr?.handoff_rules as Record<string, unknown>) || {};

    if (existingSdr) {
      await supabase
        .from('sdr_configurations')
        .update({
          is_active: true,
          agent_name: targetAgent.name,
          company_pitch: targetAgent.companyPitch || null,
          objection_playbook: targetAgent.objectionPlaybook || [],
          handoff_rules: {
            min_bant_score: existingHandoff.min_bant_score ?? 70,
            auto_offer_meeting: true,
            booking_url: targetAgent.bookingUrl || existingHandoff.booking_url || '',
          },
          updated_at: new Date().toISOString(),
        })
        .eq('account_id', accountId);
    } else {
      await supabase.from('sdr_configurations').insert({
        account_id: accountId,
        is_active: true,
        agent_name: targetAgent.name,
        company_pitch: targetAgent.companyPitch || null,
        objection_playbook: targetAgent.objectionPlaybook || [],
        handoff_rules: {
          min_bant_score: 70,
          auto_offer_meeting: true,
          booking_url: targetAgent.bookingUrl || '',
        },
      });
    }

    return NextResponse.json({
      success: true,
      presetId: savedPresetId,
      applied: {
        name: targetAgent.name,
        pitch: targetAgent.companyPitch,
        channelId: whatsappChannelId,
        objectionsCount: targetAgent.objectionPlaybook?.length || 0,
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
