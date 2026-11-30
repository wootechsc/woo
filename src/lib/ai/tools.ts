import { supabaseAdmin } from './admin-client'
import { computeBantScore, type BantAssessment } from './sdr-agent'
import { retrieveKnowledge } from './knowledge'
import { loadAiConfig } from './config'
import { computeAvailableSlots } from '@/lib/scheduling/slots'

export * from './tool-definitions'

export interface ToolContext {
  accountId: string
  conversationId?: string
  contactId?: string
  userId?: string
}

export interface ToolExecutionResult {
  tool: string
  success: boolean
  data?: unknown
  error?: string
}

export async function executeAgentTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<ToolExecutionResult> {
  const db = supabaseAdmin()

  try {
    switch (toolName) {
      case 'classify_conversation': {
        if (!ctx.conversationId) return { tool: toolName, success: false, error: 'conversationId é obrigatório' }
        const requested = args.classification === 'opportunity' ? 'opportunity' : 'contact'
        const confidence = Math.max(0, Math.min(1, Number(args.confidence) || 0))
        const commercialSignal = args.commercial_signal === true
        // A model cannot promote a relationship-only touch or a reactivation attempt
        // into a deal without an explicit commercial signal from the customer.
        const classification = requested === 'opportunity' && commercialSignal && confidence >= 0.7
          ? 'opportunity'
          : 'contact'
        const reason = String(args.reason || 'Classificação automática da conversa.').trim().slice(0, 1000)
        const { error } = await db.from('conversations').update({
          commercial_classification: classification,
          commercial_confidence: confidence,
          commercial_reason: reason,
          commercial_last_evaluated_at: new Date().toISOString(),
        }).eq('id', ctx.conversationId).eq('account_id', ctx.accountId)
        if (error) return { tool: toolName, success: false, error: error.message }
        return { tool: toolName, success: true, data: { classification, confidence, reason, lifecycle: args.lifecycle || 'unknown' } }
      }
      case 'check_availability': {
        const date = String(args.date || '').trim()
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          return { tool: toolName, success: false, error: 'Informe uma data válida no formato YYYY-MM-DD.' }
        }
        const serviceQuery = String(args.service_name || '').toLowerCase().trim()
        const staffQuery = String(args.staff_name || '').toLowerCase().trim()

        const [servicesRes, staffRes, resourcesRes, availabilityRes, meetingsRes, settingsRes] =
          await Promise.all([
            db.from('scheduling_services').select('id, name, duration_minutes, buffer_minutes, price, requires_resource').eq('account_id', ctx.accountId).eq('is_active', true),
            db.from('scheduling_staff').select('id, name, role, specialty, scheduling_staff_services(service_id)').eq('account_id', ctx.accountId).eq('is_active', true),
            db.from('scheduling_resources').select('id, name').eq('account_id', ctx.accountId).eq('is_active', true),
            db.from('scheduling_availability').select('weekday, start_time, end_time, staff_id, is_active').eq('account_id', ctx.accountId).eq('is_active', true),
            db.from('meetings').select('scheduled_start, scheduled_end, staff_id, resource_id').eq('account_id', ctx.accountId).in('status', ['scheduled', 'confirmed', 'in_progress']).gte('scheduled_start', `${date}T00:00:00-03:00`).lte('scheduled_start', `${date}T23:59:59-03:00`),
            db.from('scheduling_settings').select('niche_label, custom_fields, booking_rules').eq('account_id', ctx.accountId).maybeSingle(),
          ])

        const services = servicesRes.data ?? []
        const matchedService = serviceQuery
          ? services.find((s) => s.name.toLowerCase().includes(serviceQuery)) ?? services[0]
          : services[0]

        const staffList = staffRes.data ?? []
        const matchedStaff = staffQuery
          ? staffList.find((st) => st.name.toLowerCase().includes(staffQuery))
          : undefined

        const eligibleStaffIds = staffList
          .filter((st) => {
            if (!matchedService) return true
            const links = Array.isArray(st.scheduling_staff_services) ? st.scheduling_staff_services : []
            return links.length === 0 || links.some((l: { service_id?: string }) => l.service_id === matchedService.id)
          })
          .map((st) => st.id)

        const rules = (settingsRes.data?.booking_rules ?? {}) as Record<string, unknown>
        const slots = computeAvailableSlots({
          date,
          durationMinutes: Number(matchedService?.duration_minutes ?? 60),
          bufferMinutes: Number(matchedService?.buffer_minutes ?? 0),
          slotIntervalMinutes: Number(rules.slot_interval_minutes ?? 30),
          minAdvanceHours: Number(rules.min_advance_hours ?? 1),
          availability: availabilityRes.data ?? [],
          busyMeetings: meetingsRes.data ?? [],
          candidateStaffIds: eligibleStaffIds,
          requestedStaffId: matchedStaff?.id ?? null,
          candidateResourceIds: (resourcesRes.data ?? []).map((r) => r.id),
          requiresResource: Boolean(matchedService?.requires_resource),
        })

        return {
          tool: toolName,
          success: true,
          data: {
            date,
            niche: settingsRes.data?.niche_label ?? 'Negócio Local',
            service: matchedService ? { name: matchedService.name, duration_minutes: matchedService.duration_minutes, price: matchedService.price } : null,
            available_times: slots.map((s) => s.label),
            required_custom_fields: Array.isArray(settingsRes.data?.custom_fields)
              ? settingsRes.data.custom_fields
              : [],
            services_catalog: services.map((s) => ({ name: s.name, duration_minutes: s.duration_minutes, price: s.price })),
            staff_list: staffList.map((st) => ({ name: st.name, role: st.role, specialty: st.specialty })),
          },
        }
      }

      case 'schedule_meeting': {
        const title = String(args.title || 'Agendamento')
        const startRaw = String(args.scheduled_start || '')
        let startDate = new Date(startRaw)
        if (Number.isNaN(startDate.getTime())) {
          startDate = new Date(Date.now() + 24 * 3600 * 1000)
        }

        // Try matching configured service & staff if provided
        const serviceQuery = String(args.service_name || '').toLowerCase().trim()
        const staffQuery = String(args.staff_name || '').toLowerCase().trim()

        let matchedService: { id: string; name: string; duration_minutes: number; price: number | null; requires_resource?: boolean } | null = null
        let matchedStaff: { id: string; name: string } | null = null

        if (serviceQuery) {
          const { data: svcs } = await db
            .from('scheduling_services')
            .select('id, name, duration_minutes, price, requires_resource')
            .eq('account_id', ctx.accountId)
            .eq('is_active', true)
          matchedService = (svcs ?? []).find((s) => s.name.toLowerCase().includes(serviceQuery)) ?? null
        }

        if (staffQuery) {
          const { data: staffRows } = await db
            .from('scheduling_staff')
            .select('id, name')
            .eq('account_id', ctx.accountId)
            .eq('is_active', true)
          matchedStaff = (staffRows ?? []).find((st) => st.name.toLowerCase().includes(staffQuery)) ?? null
        }

        const duration = Number(args.duration_minutes) || Number(matchedService?.duration_minutes) || 30
        const endDate = new Date(startDate.getTime() + duration * 60 * 1000)

        // Check conflict if staff matched
        if (matchedStaff) {
          const { data: conflicts } = await db
            .from('meetings')
            .select('id, title')
            .eq('account_id', ctx.accountId)
            .eq('staff_id', matchedStaff.id)
            .in('status', ['scheduled', 'confirmed', 'in_progress'])
            .lt('scheduled_start', endDate.toISOString())
            .gt('scheduled_end', startDate.toISOString())
          if (conflicts && conflicts.length > 0) {
            return {
              tool: toolName,
              success: false,
              error: `${matchedStaff.name} já possui um agendamento neste horário. Consulte check_availability para oferecer outro horário.`,
            }
          }
        }

        let dealId: string | null = null
        if (ctx.conversationId) {
          const { data: convDeal } = await db
            .from('deals')
            .select('id')
            .eq('conversation_id', ctx.conversationId)
            .maybeSingle()
          dealId = convDeal?.id || null
        }

        const customData =
          args.custom_data && typeof args.custom_data === 'object'
            ? args.custom_data
            : {}

        const { data: meeting, error } = await db
          .from('meetings')
          .insert({
            account_id: ctx.accountId,
            conversation_id: ctx.conversationId || null,
            contact_id: ctx.contactId || null,
            deal_id: dealId,
            service_id: matchedService?.id || null,
            staff_id: matchedStaff?.id || null,
            title,
            scheduled_start: startDate.toISOString(),
            scheduled_end: endDate.toISOString(),
            meeting_url: (args.meeting_url as string) || null,
            notes: (args.notes as string) || 'Agendado automaticamente pelo Agente de IA.',
            price: matchedService?.price ?? null,
            custom_data: customData,
            source: 'ai_agent',
            provider: 'internal',
            status: 'scheduled',
          })
          .select('id, title, scheduled_start, scheduled_end')
          .single()

        if (error) {
          return { tool: toolName, success: false, error: error.message }
        }

        return {
          tool: toolName,
          success: true,
          data: {
            meeting_id: meeting.id,
            title: meeting.title,
            scheduled_start: meeting.scheduled_start,
            service: matchedService?.name ?? null,
            staff: matchedStaff?.name ?? null,
            message: 'Agendamento realizado com sucesso na agenda do CRM.',
          },
        }
      }

      case 'qualify_lead': {
        const budget = (args.budget_status as BantAssessment['budget_status']) || 'unknown'
        const authority = (args.authority_status as BantAssessment['authority_status']) || 'unknown'
        const timeline = (args.timeline_status as BantAssessment['timeline_status']) || 'unknown'
        const needSummary = String(args.need_summary || '').trim() || 'Necessidade identificada'

        const score = computeBantScore({
          budget,
          authority,
          hasNeed: needSummary.length > 5,
          timeline,
        })

        const stage = score >= 70 ? 'scheduling' : 'qualifying'

        if (ctx.conversationId) {
          const { data: existing } = await db
            .from('sdr_qualifications')
            .select('id')
            .eq('conversation_id', ctx.conversationId)
            .maybeSingle()

          const payload = {
            account_id: ctx.accountId,
            conversation_id: ctx.conversationId,
            contact_id: ctx.contactId || null,
            budget_status: budget,
            authority_status: authority,
            need_summary: needSummary,
            timeline_status: timeline,
            bant_score: score,
            stage,
          }

          if (existing) {
            await db.from('sdr_qualifications').update(payload).eq('id', existing.id)
          } else {
            await db.from('sdr_qualifications').insert(payload)
          }
        }

        return {
          tool: toolName,
          success: true,
          data: {
            bant_score: score,
            stage,
            message: `Lead qualificado com BANT score de ${score}/100.`,
          },
        }
      }

      case 'update_crm_stage': {
        const stageName = String(args.stage_name || '').toLowerCase().trim()
        if (!stageName) {
          return { tool: toolName, success: false, error: 'stage_name é obrigatório' }
        }

        let deal: { id: string; pipeline_id: string } | null = null
        if (ctx.conversationId) {
          const { data: d } = await db
            .from('deals')
            .select('id, pipeline_id')
            .eq('conversation_id', ctx.conversationId)
            .maybeSingle()
          deal = d
        }
        if (!deal && ctx.contactId) {
          const { data: d } = await db
            .from('deals')
            .select('id, pipeline_id')
            .eq('contact_id', ctx.contactId)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle()
          deal = d
        }

        if (deal?.pipeline_id) {
          const { data: stages } = await db
            .from('pipeline_stages')
            .select('id, name')
            .eq('pipeline_id', deal.pipeline_id)

          const matched = stages?.find((s: { id: string; name: string }) =>
            s.name.toLowerCase().includes(stageName) || stageName.includes(s.name.toLowerCase())
          )

          if (matched) {
            await db
              .from('deals')
              .update({
                stage_id: matched.id,
                notes: args.notes ? String(args.notes) : undefined,
                updated_at: new Date().toISOString(),
              })
              .eq('id', deal.id)

            return {
              tool: toolName,
              success: true,
              data: { deal_id: deal.id, new_stage: matched.name },
            }
          }
        }

        return {
          tool: toolName,
          success: false,
          error: 'Nenhum negócio ou estágio compatível encontrado no funil.',
        }
      }

      case 'transfer_to_human': {
        const reason = String(args.reason || 'Atendimento transferido pelo agente de IA.')

        if (ctx.conversationId) {
          const config = await loadAiConfig(db, ctx.accountId).catch(() => null)
          const update: Record<string, unknown> = {
            ai_autoreply_disabled: true,
            ai_handoff_summary: `[Agente Autônomo] ${reason}`,
          }
          if (config?.handoffAgentId) {
            update.assigned_agent_id = config.handoffAgentId
          }
          await db.from('conversations').update(update).eq('id', ctx.conversationId)
        }

        return {
          tool: toolName,
          success: true,
          data: {
            handed_off: true,
            message: 'Conversa transferida com sucesso para atendimento humano.',
          },
        }
      }

      case 'search_knowledge_base': {
        const query = String(args.query || '').trim()
        if (!query) return { tool: toolName, success: false, error: 'query é obrigatória' }

        const config = await loadAiConfig(db, ctx.accountId, { requireActive: false }).catch(() => null)
        if (!config) return { tool: toolName, success: false, error: 'Configuração de IA não encontrada' }

        const snippets = await retrieveKnowledge(db, ctx.accountId, config, query)
        return {
          tool: toolName,
          success: true,
          data: { snippets },
        }
      }

      default:
        return { tool: toolName, success: false, error: `Ferramenta desconhecida: ${toolName}` }
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return { tool: toolName, success: false, error: msg }
  }
}
