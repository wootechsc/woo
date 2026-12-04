import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'

interface ProductPatch {
  name?: string
  description?: string | null
  sku?: string | null
  priceCents?: number
  currency?: string
  isActive?: boolean
  metadata?: Record<string, unknown>
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const ctx = await requireRole('admin')
    const body = (await request.json().catch(() => ({}))) as ProductPatch

    const patch: Record<string, unknown> = {}
    if (body.name !== undefined) {
      const name = body.name.trim()
      if (!name) {
        return NextResponse.json({ error: 'Nome é obrigatório.' }, { status: 400 })
      }
      patch.name = name
    }
    if (body.description !== undefined) {
      patch.description = body.description?.trim() || null
    }
    if (body.sku !== undefined) patch.sku = body.sku?.trim() || null
    if (body.priceCents !== undefined) {
      if (!Number.isInteger(body.priceCents) || body.priceCents < 0) {
        return NextResponse.json(
          { error: 'Preço em centavos inválido.' },
          { status: 400 },
        )
      }
      patch.price_cents = body.priceCents
    }
    if (body.currency !== undefined) patch.currency = body.currency
    if (body.isActive !== undefined) patch.is_active = body.isActive
    if (body.metadata !== undefined) patch.metadata = body.metadata

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'Nada para atualizar.' }, { status: 400 })
    }

    const { data, error } = await ctx.supabase
      .from('catalog_products')
      .update(patch)
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .select('*')
      .maybeSingle()
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    if (!data) {
      return NextResponse.json({ error: 'Produto não encontrado.' }, { status: 404 })
    }
    return NextResponse.json({ product: data })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const ctx = await requireRole('admin')
    const { error } = await ctx.supabase
      .from('catalog_products')
      .update({ is_active: false })
      .eq('id', id)
      .eq('account_id', ctx.accountId)
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return NextResponse.json({ success: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
