import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'

interface ProductBody {
  name?: string
  description?: string
  sku?: string
  priceCents?: number
  currency?: string
  isActive?: boolean
  metadata?: Record<string, unknown>
}

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer')
    const url = new URL(request.url)
    const search = url.searchParams.get('q')?.trim()
    const activeOnly = url.searchParams.get('active') !== 'false'

    let query = ctx.supabase
      .from('catalog_products')
      .select('*')
      .eq('account_id', ctx.accountId)
      .order('name', { ascending: true })
      .limit(500)
    if (activeOnly) query = query.eq('is_active', true)
    if (search) query = query.ilike('name', `%${search}%`)

    const { data, error } = await query
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return NextResponse.json({ products: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('admin')
    const body = (await request.json().catch(() => ({}))) as ProductBody
    const name = body.name?.trim()
    if (!name) {
      return NextResponse.json({ error: 'Nome é obrigatório.' }, { status: 400 })
    }
    if (!Number.isInteger(body.priceCents) || (body.priceCents ?? -1) < 0) {
      return NextResponse.json(
        { error: 'Preço em centavos inválido.' },
        { status: 400 },
      )
    }

    const { data, error } = await ctx.supabase
      .from('catalog_products')
      .insert({
        account_id: ctx.accountId,
        name,
        description: body.description?.trim() || null,
        sku: body.sku?.trim() || null,
        price_cents: body.priceCents,
        currency: body.currency ?? 'BRL',
        is_active: body.isActive ?? true,
        metadata: body.metadata ?? {},
        created_by_user_id: ctx.userId,
      })
      .select('*')
      .single()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return NextResponse.json({ product: data }, { status: 201 })
  } catch (err) {
    return toErrorResponse(err)
  }
}
