import type { SupabaseClient } from '@supabase/supabase-js'
import { loadAiConfig } from './config'
import { generateFreeLlm } from './providers/freellm'
import { aiRequestTimeoutMs } from './defaults'

const TAGS = ['familiar', 'pessoal', 'cliente', 'fornecedor'] as const
type ContactTagName = (typeof TAGS)[number]

/** Classifies one inbound conversation and applies one stable CRM tag. */
export async function classifyConversationAndTagContact(input: {
  db: SupabaseClient
  accountId: string
  contactId: string
  conversationId: string
  userId: string
}): Promise<ContactTagName | null> {
  const { db, accountId, contactId, conversationId, userId } = input
  const config = await loadAiConfig(db, accountId).catch(() => null)
  if (!config || config.provider !== 'freellm') return null

  const { data: messages } = await db
    .from('messages')
    .select('sender_type,content_text,metadata,created_at')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(30)
  const transcript = (messages ?? []).reverse().map((m) => {
    const meta = (m.metadata ?? {}) as Record<string, unknown>
    const audio = typeof meta.transcription === 'string' ? `\n[Áudio transcrito: ${meta.transcription}]` : ''
    return `${m.sender_type === 'customer' ? 'Contato' : 'Empresa'}: ${m.content_text ?? ''}${audio}`
  }).join('\n')
  if (!transcript.trim()) return null

  const result = await generateFreeLlm({
    apiKey: config.apiKey,
    model: config.model || 'auto',
    baseUrl: config.baseUrl,
    endpointType: config.freellmEndpointType || 'chat_completions',
    timeoutMs: Math.min(aiRequestTimeoutMs(), 12000),
    systemPrompt: 'Classifique a conversa em exatamente uma categoria: familiar, pessoal, cliente ou fornecedor. Familiar é assunto de família; pessoal é assunto privado não familiar; cliente é relação comercial de compra/contratação ou cliente atual; fornecedor é empresa/pessoa que fornece produtos ou serviços para a empresa. Responda somente JSON válido: {"tag":"familiar|pessoal|cliente|fornecedor"}. Não invente dados.',
    messages: [{ role: 'user', content: transcript }],
  })
  let tag: ContactTagName | null = null
  try {
    const parsed = JSON.parse(result.text.match(/\{[\s\S]*\}/)?.[0] ?? '{}') as { tag?: string }
    if (TAGS.includes(parsed.tag as ContactTagName)) tag = parsed.tag as ContactTagName
  } catch { return null }
  if (!tag) return null

  const { data: existing } = await db.from('tags').select('id').eq('account_id', accountId).ilike('name', tag).maybeSingle()
  let tagId = existing?.id as string | undefined
  if (!tagId) {
    const { data: created } = await db.from('tags').insert({ account_id: accountId, user_id: userId, name: tag, color: '#64748b' }).select('id').single()
    tagId = created?.id
  }
  if (!tagId) return null
  const { data: categoryTags } = await db.from('tags').select('id,name').eq('account_id', accountId).in('name', [...TAGS])
  const oldTagIds = (categoryTags ?? []).map((candidate) => candidate.id).filter((id) => id !== tagId)
  if (oldTagIds.length > 0) {
    await db.from('contact_tags').delete().eq('contact_id', contactId).in('tag_id', oldTagIds)
  }
  await db.from('contact_tags').upsert({ contact_id: contactId, tag_id: tagId }, { onConflict: 'contact_id,tag_id', ignoreDuplicates: true })
  return tag
}
