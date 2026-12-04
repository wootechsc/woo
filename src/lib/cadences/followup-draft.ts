// ============================================================
// Reviewable cadence follow-up drafts.
//
// A step marked `requires_human_review` never auto-sends. Instead the
// queue creates a draft the agent can edit in the Inbox composer.
// Draft creation / editing / discarding never counts as a send; the
// send metric only advances when the agent actually sends the message.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'
import {
  interpolateVariables,
  personalizeMessageWithAi,
  type CadenceStep,
  type LeadContext,
} from './engine'

export interface FollowupDraft {
  id: string
  account_id: string
  cadence_id: string | null
  enrollment_id: string | null
  step_id: string | null
  contact_id: string | null
  conversation_id: string | null
  channel: string
  status: 'draft' | 'sent' | 'discarded'
  base_text: string
  draft_text: string
  ai_used: boolean
  created_by_user_id: string | null
  sent_message_id: string | null
  sent_at: string | null
  discarded_at: string | null
  created_at: string
  updated_at: string
}

interface EnrollmentRow {
  id: string
  account_id: string
  cadence_id: string
  contact_id: string | null
  lead_id: string | null
  current_step_order: number
  cadence?: {
    id: string
    name?: string
    settings?: Record<string, unknown>
    cadence_steps?: CadenceStep[]
  } | null
  prospecting_leads?: Partial<LeadContext> | null
  contacts?: {
    id?: string
    name?: string | null
    phone?: string | null
    email?: string | null
    company?: string | null
    city?: string | null
  } | null
}

function leadContextFrom(row: EnrollmentRow): LeadContext {
  const contact = row.contacts
  const lead = row.prospecting_leads
  return {
    id: row.lead_id ?? row.contact_id ?? row.id,
    name: contact?.name || lead?.name || 'Cliente',
    firstName: (contact?.name || lead?.name || '').split(' ')[0],
    companyName: contact?.company || lead?.companyName,
    phone: contact?.phone || lead?.phone,
    email: contact?.email || lead?.email,
    city: contact?.city || lead?.city,
  }
}

export function pickStepForEnrollment(
  steps: CadenceStep[] | undefined,
  currentStepOrder: number,
): CadenceStep | null {
  if (!steps || steps.length === 0) return null
  const sorted = [...steps].sort((a, b) => a.step_order - b.step_order)
  return (
    sorted.find((s) => s.step_order === currentStepOrder) ??
    sorted.find((s) => s.step_order >= currentStepOrder) ??
    sorted[sorted.length - 1]
  )
}

/**
 * Create a draft from an enrollment's current cadence step. AI is
 * optional; when generation fails the interpolated base text is used,
 * so the action stays usable in text-only accounts.
 */
export async function createFollowupDraft(
  db: SupabaseClient,
  input: {
    accountId: string
    enrollmentId: string
    userId?: string | null
    conversationId?: string | null
    useAi?: boolean
  },
): Promise<FollowupDraft> {
  const { data, error } = await db
    .from('cadence_enrollments')
    .select(
      '*, cadence:cadences(id, name, settings, cadence_steps(*)), prospecting_leads(*), contacts(id, name, phone, email, company, city)',
    )
    .eq('id', input.enrollmentId)
    .eq('account_id', input.accountId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) throw new Error('Inscrição não encontrada nesta conta.')

  const row = data as unknown as EnrollmentRow
  const step = pickStepForEnrollment(
    row.cadence?.cadence_steps,
    row.current_step_order ?? 1,
  )
  if (!step) throw new Error('A cadência não possui passos configurados.')

  const lead = leadContextFrom(row)
  const baseText = interpolateVariables(step.template_body ?? '', lead)

  let draftText = baseText
  let aiUsed = false
  if (input.useAi && step.ai_personalize !== false) {
    try {
      draftText = await personalizeMessageWithAi(
        input.accountId,
        step.template_body ?? baseText,
        lead,
        step.ai_prompt,
      )
      aiUsed = draftText.trim() !== baseText.trim()
    } catch {
      draftText = baseText
    }
  }

  const { data: draft, error: insertError } = await db
    .from('cadence_followup_drafts')
    .insert({
      account_id: input.accountId,
      cadence_id: row.cadence_id,
      enrollment_id: row.id,
      step_id: step.id ?? null,
      contact_id: row.contact_id,
      conversation_id: input.conversationId ?? null,
      channel: step.channel,
      status: 'draft',
      base_text: baseText,
      draft_text: draftText,
      ai_used: aiUsed,
      created_by_user_id: input.userId ?? null,
    })
    .select('*')
    .single()

  if (insertError) throw new Error(insertError.message)
  return draft as FollowupDraft
}

export async function updateFollowupDraftText(
  db: SupabaseClient,
  input: { accountId: string; draftId: string; text: string },
): Promise<FollowupDraft> {
  const { data, error } = await db
    .from('cadence_followup_drafts')
    .update({ draft_text: input.text })
    .eq('id', input.draftId)
    .eq('account_id', input.accountId)
    .eq('status', 'draft')
    .select('*')
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error('Rascunho não encontrado ou já finalizado.')
  return data as FollowupDraft
}

export async function markFollowupDraftSent(
  db: SupabaseClient,
  input: {
    accountId: string
    draftId: string
    messageId?: string | null
  },
): Promise<FollowupDraft> {
  const now = new Date().toISOString()
  const { data, error } = await db
    .from('cadence_followup_drafts')
    .update({
      status: 'sent',
      sent_at: now,
      sent_message_id: input.messageId ?? null,
    })
    .eq('id', input.draftId)
    .eq('account_id', input.accountId)
    .eq('status', 'draft')
    .select('*')
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error('Rascunho não encontrado ou já finalizado.')

  // Only now does the cadence send metric advance.
  const draft = data as FollowupDraft
  if (draft.enrollment_id && draft.cadence_id) {
    await db.from('cadence_logs').insert({
      account_id: input.accountId,
      enrollment_id: draft.enrollment_id,
      cadence_id: draft.cadence_id,
      step_id: draft.step_id,
      channel: draft.channel,
      status: 'sent',
      message_rendered: draft.draft_text,
    })
  }
  return draft
}

export async function discardFollowupDraft(
  db: SupabaseClient,
  input: { accountId: string; draftId: string },
): Promise<FollowupDraft> {
  const now = new Date().toISOString()
  const { data, error } = await db
    .from('cadence_followup_drafts')
    .update({ status: 'discarded', discarded_at: now })
    .eq('id', input.draftId)
    .eq('account_id', input.accountId)
    .eq('status', 'draft')
    .select('*')
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error('Rascunho não encontrado ou já finalizado.')
  return data as FollowupDraft
}
