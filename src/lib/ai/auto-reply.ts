import { supabaseAdmin } from './admin-client'
import { loadAiConfig } from './config'
import { buildConversationContext } from './context'
import { retrieveKnowledge } from './knowledge'
import { generateReply } from './generate'
import { buildSystemPrompt, limitWhatsAppReply } from './defaults'
import { buildHandoffSummary } from './handoff'
import { logAiUsage } from './usage'
import { latestUserMessage } from './query'
import {
  engineSendText,
  engineSendMedia,
  loadAccountMetaCredentials,
  resolveAccountWhatsAppConnection,
} from '@/lib/flows/meta-send'
import { synthesizeSpeech } from '@/lib/voice/voicebox-client'
import { sendTypingIndicator } from '@/lib/whatsapp/meta-api'
import { isGroupJid } from '@/lib/whatsapp/waha-identity'
import { wahaProvider } from '@/lib/whatsapp/providers/waha-provider'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import {
  AI_BATCH_DEBOUNCE_MS,
  claimAiInboundBatch,
  enqueueAiInboundBatch,
  finishAiInboundBatch,
  getAiInboundBatch,
  isAiBatchActive,
} from '@/lib/inbox/ai-batching'

export interface DispatchArgs {
  /** Tenancy key — drives config, contact, and whatsapp_config lookups. */
  accountId: string
  conversationId: string
  contactId: string
  /** The account's WhatsApp config owner, used for the outbound send's
   *  audit columns (mirrors how the flow runner passes it through). */
  configOwnerUserId: string
  /** Meta's wamid or external message ID of the customer message we're replying to. */
  inboundMessageId?: string
}

type AiReplyOutcome = 'sent' | 'handoff' | 'cancelled' | 'skipped' | 'failed'

const localBatchTimers = new Map<string, NodeJS.Timeout>()

/**
 * AI auto-reply for a freshly-arrived inbound message.
 *
 * Invoked from WhatsApp webhooks (both WAHA and Meta Cloud API). In
 * production the message is appended to a durable, conversation-scoped
 * batch and processed after a short debounce, so rapid consecutive
 * messages share one reply. In tests (debounce 0) it processes inline,
 * preserving the existing unit-test contract.
 *
 * Never throws — failures are logged and gracefully handled.
 */
export async function dispatchInboundToAiReply(
  args: DispatchArgs,
): Promise<void> {
  if (AI_BATCH_DEBOUNCE_MS <= 0) {
    await processInboundAiReply(args)
    return
  }

  const db = supabaseAdmin()
  const batchId = await enqueueAiInboundBatch(db, args)
  if (!batchId) {
    // Durable queue unavailable (e.g. migration not applied yet). Fall
    // back to inline processing so replies never silently stop.
    await processInboundAiReply(args)
    return
  }

  scheduleLocalBatchProcessing(batchId)
}

function scheduleLocalBatchProcessing(
  batchId: string,
  delayMs = AI_BATCH_DEBOUNCE_MS + 50,
): void {
  const existing = localBatchTimers.get(batchId)
  if (existing) clearTimeout(existing)
  const timer = setTimeout(() => {
    localBatchTimers.delete(batchId)
    void processAiInboundBatch(batchId)
  }, Math.max(50, delayMs))
  // Don't keep the Node process alive solely for this timer.
  if (typeof timer.unref === 'function') timer.unref()
  localBatchTimers.set(batchId, timer)
}

/**
 * Worker entry point. Claims a due batch atomically and processes it.
 * Safe to call from multiple replicas / a cron endpoint: only one caller
 * wins the claim, and a cancelled batch is never sent.
 */
export async function processAiInboundBatch(
  batchId: string,
): Promise<AiReplyOutcome> {
  const db = supabaseAdmin()
  const batch = await getAiInboundBatch(db, batchId)
  if (!batch || batch.status !== 'pending') return 'skipped'

  const claimed = await claimAiInboundBatch(db, batchId)
  if (!claimed) return 'skipped'

  let outcome: AiReplyOutcome = 'failed'
  try {
    outcome = await processInboundAiReply(
      {
        accountId: batch.account_id,
        conversationId: batch.conversation_id,
        contactId: batch.contact_id ?? '',
        configOwnerUserId: batch.config_owner_user_id ?? batch.account_id,
        inboundMessageId: batch.eligible_message_ids[0],
      },
      batchId,
    )
  } catch (err) {
    console.error('[ai auto-reply] batch processing failed:', err)
  }

  await finishAiInboundBatch(db, batchId, {
    status:
      outcome === 'sent'
        ? 'sent'
        : outcome === 'cancelled'
          ? 'cancelled'
          : 'failed',
    error: outcome === 'failed' ? 'reply_not_sent' : null,
  })

  return outcome
}

async function processInboundAiReply(
  args: DispatchArgs,
  batchId?: string,
): Promise<AiReplyOutcome> {
  const {
    accountId,
    conversationId,
    contactId,
    configOwnerUserId,
    inboundMessageId,
  } = args

  try {
    const db = supabaseAdmin()

    const config = await loadAiConfig(db, accountId)
    if (batchId && !(await isAiBatchActive(db, batchId))) return 'cancelled'
    if (!config || !config.autoReplyEnabled) return 'skipped'

    // Deterministic, user-configured responders win over the LLM
    const { data: autoResponders } = await db
      .from('automations')
      .select('id')
      .eq('account_id', accountId)
      .eq('is_active', true)
      .in('trigger_type', ['new_message_received', 'keyword_match'])
      .limit(1)
    if (autoResponders && autoResponders.length > 0) return 'skipped'

    const { data: conv, error: convErr } = await db
      .from('conversations')
      .select('assigned_agent_id, ai_autoreply_disabled, ai_paused_at, ai_reply_count, channel_id, channel_type')
      .eq('id', conversationId)
      .maybeSingle()
    if (convErr || !conv) return 'skipped'
    if (conv.ai_autoreply_disabled || conv.ai_paused_at) return 'cancelled' // handed off / paused / turned off

    const { data: contact } = await db
      .from('contacts')
      .select('phone')
      .eq('id', contactId)
      .maybeSingle()

    const messages = await buildConversationContext(db, conversationId)
    if (messages.length === 0) return 'skipped'

    // An explicit request for a human always hands the conversation off,
    // even when the channel is running an AI agent.
    const latestText = latestUserMessage(messages).trim()
    if (/\b(atendente|humano|pessoa|ser humano|falar com alguém|falar com algu[eé]m|atendimento humano)\b/i.test(latestText)) {
      const { data: channel } = conv.channel_id
        ? await db.from('whatsapp_channels').select('human_fallback_user_id').eq('id', conv.channel_id).eq('account_id', accountId).maybeSingle()
        : { data: null }
      await db.from('conversations').update({
        ai_autoreply_disabled: true,
        ai_handoff_summary: 'Cliente solicitou atendimento humano.',
        ...(channel?.human_fallback_user_id ? { assigned_agent_id: channel.human_fallback_user_id } : {}),
      }).eq('id', conversationId).eq('account_id', accountId)
      return 'handoff'
    }

    // Throttle against rate limits
    const acctLimit = checkRateLimit(
      `ai-autoreply:${accountId}`,
      RATE_LIMITS.aiAutoReplyAccount,
    )
    if (!acctLimit.success) {
      console.warn(
        `[ai auto-reply] account ${accountId} hit the per-account rate limit — skipping this inbound.`,
      )
      return 'skipped'
    }

    // Check if an AI agent is bound specifically to this WhatsApp instance / channel / omnichannel
    let activeAgentPreset: {
      name: string
      system_prompt: string
      company_pitch?: string | null
      objection_playbook?: Array<{ objection: string; response: string }>
      handoff_rules?: {
        min_bant_score?: number
        auto_offer_meeting?: boolean
        booking_url?: string
      }
      voice_enabled?: boolean
      voice_profile_id?: string | null
      voice_reply_mode?: 'text' | 'voice' | 'text_and_voice'
      voice_speed?: number | null
      flow_id?: string | null
      whatsapp_channel_ids?: string[]
      supported_channels?: string[]
      human_delay_enabled?: boolean
      typing_speed_wpm?: number
      autonomous_actions?: {
        update_contact?: boolean
        move_deal?: boolean
        schedule_meeting?: boolean
      }
      ignore_groups?: boolean | null
    } | null = null
    let channelBoundAgent = false
    let channelIgnoresGroups = true

    try {
      if (conv.channel_id) {
        // 1. Direct match on whatsapp_channels.ai_agent_id
        const { data: ch } = await db
          .from('whatsapp_channels')
          .select('ai_agent_id, ignore_groups')
          .eq('id', conv.channel_id)
          .maybeSingle()

        if (ch && (ch as { ignore_groups?: boolean | null }).ignore_groups === false) {
          channelIgnoresGroups = false
        }

        if (ch?.ai_agent_id) {
          const { data: linkedAgent } = await db
            .from('ai_agent_presets')
            .select('*')
            .eq('id', ch.ai_agent_id)
            .eq('account_id', accountId)
            .eq('is_active', true)
            .maybeSingle()

          if (linkedAgent) {
            activeAgentPreset = linkedAgent as any
            channelBoundAgent = true
          }
        }

        // 2. Direct match on ai_agent_presets with whatsapp_channel_id or array whatsapp_channel_ids
        if (!activeAgentPreset) {
          const { data: channelAgent } = await db
            .from('ai_agent_presets')
            .select('*')
            .eq('account_id', accountId)
            .or(`whatsapp_channel_id.eq.${conv.channel_id},whatsapp_channel_ids.cs.{${conv.channel_id}}`)
            .eq('is_active', true)
            .order('updated_at', { ascending: false })
            .limit(1)
            .maybeSingle()

          if (channelAgent) {
            activeAgentPreset = channelAgent as any
            channelBoundAgent = true
          }
        }
      }

      // 3. Match by channel_type if non-whatsapp (e.g. webchat, instagram)
      const convChannelType = (conv as any)?.channel_type
      if (!activeAgentPreset && convChannelType && convChannelType !== 'whatsapp') {
        const { data: omnichannelAgent } = await db
          .from('ai_agent_presets')
          .select('*')
          .eq('account_id', accountId)
          .contains('supported_channels', [convChannelType])
          .eq('is_active', true)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (omnichannelAgent) {
          activeAgentPreset = omnichannelAgent as any
        }
      }

      // 4. Fallback: global active agent preset (not restricted to any single channel)
      if (!activeAgentPreset) {
        let globalQuery = db
          .from('ai_agent_presets')
          .select('*')
          .eq('account_id', accountId)

        if (typeof (globalQuery as any).is === 'function') {
          globalQuery = (globalQuery as any).is('whatsapp_channel_id', null)
        }

        const { data: globalAgent } = await globalQuery
          .eq('is_active', true)
          .order('is_favorite', { ascending: false })
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (globalAgent) {
          activeAgentPreset = globalAgent as any
        }
      }
    } catch (agentLookupErr) {
      if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
        console.warn('[ai auto-reply] agent preset lookup failed, falling back:', agentLookupErr)
      }
    }

    // Round-robin assignment is also used for inbound conversations before
    // the AI dispatcher runs. It must not suppress an agent explicitly bound
    // to this WhatsApp channel, while a human-owned conversation still wins.
    if (conv.assigned_agent_id && !channelBoundAgent) return 'skipped'

    // Respect per-instance and per-agent "Não responder dentro de grupos" setting.
    if (isGroupJid(contact?.phone)) {
      const agentIgnoresGroups = activeAgentPreset
        ? activeAgentPreset.ignore_groups !== false
        : false
      if (channelIgnoresGroups || agentIgnoresGroups) {
        return 'skipped'
      }
    }

    if (inboundMessageId || contact?.phone) {
      await showTypingIndicator(db, accountId, conversationId, contact?.phone, inboundMessageId)
    }

    // Ground the reply in the account's knowledge base (RAG)
    const knowledge = await retrieveKnowledge(
      db,
      accountId,
      config,
      latestUserMessage(messages),
    )

    // Resolve SDR persona and objection context
    let sdrContext:
      | {
          agentName?: string
          companyPitch?: string
          objections?: Array<{ objection: string; response: string }>
          bookingUrl?: string
          minBantScore?: number
        }
      | undefined

    if (activeAgentPreset) {
      sdrContext = {
        agentName: activeAgentPreset.name,
        companyPitch: activeAgentPreset.company_pitch || undefined,
        objections: activeAgentPreset.objection_playbook || [],
        bookingUrl: activeAgentPreset.handoff_rules?.booking_url,
        minBantScore: activeAgentPreset.handoff_rules?.min_bant_score,
      }
    } else {
      try {
        const { data: sdrData } = await db
          .from('sdr_configurations')
          .select('*')
          .eq('account_id', accountId)
          .eq('is_active', true)
          .maybeSingle()

        if (sdrData) {
          sdrContext = {
            agentName: sdrData.agent_name,
            companyPitch: sdrData.company_pitch,
            objections: sdrData.objection_playbook || [],
            bookingUrl: sdrData.handoff_rules?.booking_url,
            minBantScore: sdrData.handoff_rules?.min_bant_score,
          }
        }
      } catch {
        // Best-effort SDR config lookup
      }
    }

    // Check if this contact replied to a recent campaign with a dedicated replyAgent
    let campaignPromptOverride: string | null = null
    try {
      const { data: recentBroadcast } = await db
        .from('broadcast_recipients')
        .select('broadcasts(name, audience_filter)')
        .eq('contact_id', contactId)
        .eq('status', 'sent')
        .order('sent_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      const bc = (recentBroadcast as unknown as {
        broadcasts?: {
          name?: string
          audience_filter?: {
            replyAgent?: {
              name?: string
              prompt?: string
              tone?: string
              handoffRule?: string
              bookingUrl?: string
            }
          }
        }
      })?.broadcasts
      const agent = bc?.audience_filter?.replyAgent
      if (agent?.prompt) {
        campaignPromptOverride = [
          `Você é o agente "${agent.name || 'Atendente da Campanha'}", respondendo a um lead da campanha "${bc?.name || ''}".`,
          agent.tone ? `Tom de voz: ${agent.tone}.` : '',
          `Instruções principais: ${agent.prompt}`,
          agent.handoffRule ? `Regra de transferência (handoff): ${agent.handoffRule}` : '',
          agent.bookingUrl ? `Link de agendamento disponível: ${agent.bookingUrl}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      }
    } catch {
      // Best-effort campaign agent resolution
    }

    const effectiveUserPrompt =
      campaignPromptOverride ||
      activeAgentPreset?.system_prompt ||
      config.systemPrompt

    const systemPrompt = buildSystemPrompt({
      userPrompt: effectiveUserPrompt,
      mode: 'auto_reply',
      knowledge,
      sdrContext,
    })

    const { text: generatedText, handoff, usage } = await generateReply({
      config,
      systemPrompt,
      messages,
      toolContext: {
        accountId,
        conversationId,
        contactId,
        userId: configOwnerUserId,
      },
    })
    const text = limitWhatsAppReply(generatedText)

    void logAiUsage(db, {
      accountId,
      conversationId,
      mode: 'auto_reply',
      provider: config.provider,
      model: config.model,
      usage,
    })

    if (handoff || !text) {
      const summary = buildHandoffSummary({
        messages,
        replyCount: conv.ai_reply_count ?? 0,
      })
      const update: Record<string, unknown> = {
        ai_autoreply_disabled: true,
        ai_handoff_summary: summary,
      }
      if (config.handoffAgentId && !conv.assigned_agent_id) {
        update.assigned_agent_id = config.handoffAgentId
      }
      await db.from('conversations').update(update).eq('id', conversationId)
      return 'handoff'
    }

    // A human may have replied while the model was generating. Re-check
    // authorization right before consuming a reply slot; a cancelled
    // batch must never send.
    if (batchId && !(await isAiBatchActive(db, batchId))) return 'cancelled'

    const { data: claimed, error: claimErr } = await db.rpc(
      'claim_ai_reply_slot_unlimited',
      { conversation_id: conversationId },
    )
    if (claimErr) {
      console.error('[ai auto-reply] claim_ai_reply_slot failed:', claimErr)
      return 'failed'
    }
    if (claimed !== true) return 'skipped'

    const { data: voiceConfig } = await db.from('voicebox_configs').select('enabled, default_voice_id, default_speed, fallback_to_text, max_chars').eq('account_id', accountId).maybeSingle()
    const voiceMode = activeAgentPreset?.voice_enabled ? (activeAgentPreset.voice_reply_mode || 'voice') : 'text'
    const shouldSpeak = Boolean(voiceConfig?.enabled && activeAgentPreset?.voice_enabled && voiceMode !== 'text')
    let voiceSent = false

    if (shouldSpeak && text.length <= (voiceConfig?.max_chars || 1200)) {
      try {
        const speech = await synthesizeSpeech(text, activeAgentPreset?.voice_profile_id || voiceConfig?.default_voice_id || 'woochat-consultant-pt')
        const match = speech.audioUrl.match(/^data:([^;]+);base64,(.+)$/)
        if (match) {
          const path = `account-${accountId}/voicebox/${Date.now()}-${crypto.randomUUID()}.ogg`
          const upload = await db.storage.from('chat-media').upload(path, Buffer.from(match[2], 'base64'), { contentType: match[1] || 'audio/ogg', upsert: false })
          if (!upload.error) {
            const { data: publicData } = db.storage.from('chat-media').getPublicUrl(path)
            await engineSendMedia({ accountId, userId: configOwnerUserId, conversationId, contactId, kind: 'audio', link: publicData.publicUrl, aiGenerated: true })
            voiceSent = true
          }
        } else if (/^https?:\/\//.test(speech.audioUrl)) {
          await engineSendMedia({ accountId, userId: configOwnerUserId, conversationId, contactId, kind: 'audio', link: speech.audioUrl, aiGenerated: true })
          voiceSent = true
        }
      } catch (voiceError) {
        console.warn('[ai auto-reply] Voicebox failed; falling back to text:', voiceError)
      }
    }

    // Human pacing & natural typing presence
    const humanDelayEnabled = activeAgentPreset?.human_delay_enabled !== false
    const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)

    if (humanDelayEnabled && !isTest && text) {
      const charsPerSec = Math.max(25, Math.min(60, ((activeAgentPreset?.typing_speed_wpm || 45) * 0.8)))
      const rawDelay = Math.round((text.length / charsPerSec) * 1000)
      const typingWaitMs = Math.max(1200, Math.min(4500, rawDelay))

      // Keep typing indicator active during human typing delay
      await showTypingIndicator(db, accountId, conversationId, contact?.phone, inboundMessageId)
      await new Promise((res) => setTimeout(res, typingWaitMs))
    }

    // Final authorization gate: a human reply during generation or the
    // typing delay cancels the pending automatic send.
    if (batchId && !(await isAiBatchActive(db, batchId))) return 'cancelled'

    if (!voiceSent || voiceMode === 'text_and_voice') {
      await engineSendText({ accountId, userId: configOwnerUserId, conversationId, contactId, text, aiGenerated: true })
    }
    return 'sent'
  } catch (err) {
    console.error('[ai auto-reply] dispatch failed:', err)
    return 'failed'
  }
}

/**
 * Best-effort "typing…" for the inbound we're about to answer. Swallows
 * failures (no WhatsApp config, bad token, Meta 4xx) — cosmetic indicator.
 * Resolves both WAHA (sessions) and Meta Cloud API seamlessly.
 */
async function showTypingIndicator(
  db: ReturnType<typeof supabaseAdmin>,
  accountId: string,
  conversationId: string,
  contactPhone?: string | null,
  inboundMessageId?: string,
): Promise<void> {
  try {
    let resolved = false
    try {
      const conn = await resolveAccountWhatsAppConnection(
        db,
        accountId,
        conversationId,
      )
      if (conn?.provider === 'waha') {
        const target = contactPhone || (inboundMessageId && inboundMessageId.includes('@') ? inboundMessageId : undefined)
        if (target) {
          await wahaProvider.sendTypingIndicator({
            phoneNumberId: conn.sessionName,
            accessToken: '',
            messageId: inboundMessageId || '',
            to: target,
          })
          resolved = true
        }
      } else if (conn?.provider === 'meta' && inboundMessageId) {
        await sendTypingIndicator({
          phoneNumberId: conn.phoneNumberId,
          accessToken: conn.accessToken,
          messageId: inboundMessageId,
          to: contactPhone || undefined,
        })
        resolved = true
      }
    } catch {
      // Best-effort connection resolution
    }

    if (!resolved && inboundMessageId) {
      const { phoneNumberId, accessToken } = await loadAccountMetaCredentials(
        db,
        accountId,
      )
      await sendTypingIndicator({
        phoneNumberId,
        accessToken,
        messageId: inboundMessageId,
        to: contactPhone || undefined,
      })
    }
  } catch (err) {
    console.warn('[ai auto-reply] typing indicator failed (continuing):', err)
  }
}
