import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/flows/admin-client'

type CaptureBody = {
  page_slug?: string
  name?: string
  phone?: string
  email?: string
  message?: string
  idempotency_key?: string
  utm?: Record<string, string>
}

export async function POST(request: Request) {
  const contentType = request.headers.get('content-type') ?? ''
  const body: CaptureBody | null = contentType.includes('application/json')
    ? await request.json().catch(() => null) as CaptureBody | null
    : Object.fromEntries((await request.formData()).entries()) as CaptureBody
  if (!body?.page_slug || !body.idempotency_key || !body.name?.trim() || !body.phone?.trim()) return NextResponse.json({ error: 'Página, identificador, nome e telefone são obrigatórios.' }, { status: 400 })
  const supabase = supabaseAdmin()
  const { data: page } = await supabase.from('woomaps_pages').select('id, account_id').eq('slug', body.page_slug).eq('status', 'published').maybeSingle()
  if (!page) return NextResponse.json({ error: 'Página não encontrada.' }, { status: 404 })
  const { data: existing } = await supabase.from('woomaps_capture_events').select('id, contact_id, deal_id').eq('account_id', page.account_id).eq('idempotency_key', body.idempotency_key).maybeSingle()
  if (existing) return NextResponse.json({ event: existing, duplicate: true })
  const phone = body.phone.replace(/[^\d+]/g, '')
  const { data: contact } = await supabase.from('contacts').select('id').eq('account_id', page.account_id).or(`phone.eq.${phone},phone_normalized.eq.${phone}`).maybeSingle()
  let contactId = contact?.id ?? null
  if (!contactId) {
    const { data: account } = await supabase.from('accounts').select('owner_user_id').eq('id', page.account_id).single()
    const { data: created } = await supabase.from('contacts').insert({ account_id: page.account_id, user_id: account?.owner_user_id, phone, name: body.name.trim(), email: body.email?.trim() || null }).select('id').single()
    contactId = created?.id ?? null
  }
  const { data, error } = await supabase.from('woomaps_capture_events').insert({ account_id: page.account_id, page_id: page.id, contact_id: contactId, event_type: 'form_submit', idempotency_key: body.idempotency_key, name: body.name.trim(), phone, email: body.email?.trim() || null, message: body.message?.trim() || null, utm: body.utm ?? {} }).select().single()
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ event: data }, { status: 201 })
}
