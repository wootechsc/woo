import { randomBytes } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { lineTotalCents } from './pricing'

export * from './pricing'

export interface ProposalItemInput {
  productId?: string | null
  description?: string | null
  quantity: number
  unitPriceCents?: number | null
}

export interface ResolvedItem {
  product_id: string | null
  description: string
  quantity: number
  unit_price_cents: number
  total_cents: number
  position: number
}

/**
 * Resolve item lines against the account catalog. When a productId is
 * provided the catalog price wins, so callers cannot forge a price for a
 * known product. Free-form lines require an explicit description/price.
 */
export async function resolveProposalItems(
  db: SupabaseClient,
  accountId: string,
  items: ProposalItemInput[],
): Promise<ResolvedItem[]> {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('A proposta precisa ter ao menos um item.')
  }
  if (items.length > 200) {
    throw new Error('Limite de 200 itens por proposta.')
  }

  const productIds = items
    .map((item) => item.productId)
    .filter((id): id is string => Boolean(id))

  const products = new Map<
    string,
    { id: string; name: string; price_cents: number }
  >()
  if (productIds.length > 0) {
    const { data, error } = await db
      .from('catalog_products')
      .select('id, name, price_cents')
      .eq('account_id', accountId)
      .in('id', productIds)
    if (error) throw new Error(error.message)
    for (const product of data ?? []) {
      products.set(product.id as string, product as never)
    }
    const missing = productIds.filter((id) => !products.has(id))
    if (missing.length > 0) {
      throw new Error('Um ou mais produtos não pertencem a esta conta.')
    }
  }

  return items.map((item, index) => {
    const quantity = Number(item.quantity)
    const product = item.productId ? products.get(item.productId) : undefined
    const description =
      (product?.name || item.description || '').toString().trim()
    if (!description) {
      throw new Error(`Item ${index + 1}: descrição obrigatória.`)
    }
    const unitPrice =
      product != null
        ? Number(product.price_cents)
        : Math.round(Number(item.unitPriceCents))
    if (!Number.isInteger(unitPrice) || unitPrice < 0) {
      throw new Error(`Item ${index + 1}: preço unitário inválido.`)
    }
    const total = lineTotalCents({ quantity, unitPriceCents: unitPrice })
    return {
      product_id: product?.id ?? null,
      description,
      quantity,
      unit_price_cents: unitPrice,
      total_cents: total,
      position: index,
    }
  })
}

/**
 * Ensure optional CRM references belong to the tenant before linking them
 * to a proposal/order. Prevents cross-account ids from being attached.
 */
export async function assertOwnedReferences(
  db: SupabaseClient,
  accountId: string,
  refs: {
    contactId?: string | null
    conversationId?: string | null
    dealId?: string | null
    proposalId?: string | null
  },
): Promise<void> {
  const checks: Array<[string, string | null | undefined]> = [
    ['contacts', refs.contactId],
    ['conversations', refs.conversationId],
    ['deals', refs.dealId],
    ['proposals', refs.proposalId],
  ]
  for (const [table, id] of checks) {
    if (!id) continue
    const { data } = await db
      .from(table)
      .select('id')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle()
    if (!data) {
      throw new Error(`Referência inválida: ${table}.`)
    }
  }
}

export function newProposalToken(): string {
  return randomBytes(24).toString('base64url')
}

export interface ProposalWithItems {
  proposal: Record<string, unknown>
  items: Array<Record<string, unknown>>
}

export async function getProposalByToken(
  db: SupabaseClient,
  token: string,
): Promise<ProposalWithItems | null> {
  const { data: proposal } = await db
    .from('proposals')
    .select('*')
    .eq('public_token', token)
    .maybeSingle()
  if (!proposal) return null
  const { data: items } = await db
    .from('proposal_items')
    .select('id, product_id, description, quantity, unit_price_cents, total_cents, position')
    .eq('proposal_id', proposal.id)
    .order('position', { ascending: true })
  return { proposal, items: items ?? [] }
}

export function publicProposalView(data: ProposalWithItems): {
  proposal: Record<string, unknown>
  items: Array<Record<string, unknown>>
} {
  const p = data.proposal
  return {
    proposal: {
      id: p.id,
      title: p.title,
      notes: p.notes,
      status: p.status,
      currency: p.currency,
      subtotal_cents: p.subtotal_cents,
      discount_cents: p.discount_cents,
      total_cents: p.total_cents,
      valid_until: p.valid_until,
      accepted_at: p.accepted_at,
      created_at: p.created_at,
    },
    items: data.items.map((item) => ({
      id: item.id,
      description: item.description,
      quantity: item.quantity,
      unit_price_cents: item.unit_price_cents,
      total_cents: item.total_cents,
    })),
  }
}

export interface CreatePixResult {
  orderId: string
  paymentId: string | null
  providerBillingId: string | null
  checkoutUrl: string | null
  qrCodeText: string | null
  qrCodeUrl: string | null
  configured: boolean
  warning?: string
}

/**
 * Create (or reuse) the AbacatePay Pix charge for an order. Reuses an
 * existing pending charge so repeated clicks do not open duplicate
 * billings. Returns `configured: false` when the provider is not set up
 * instead of failing the whole order.
 */
export async function createOrderPix(
  db: SupabaseClient,
  orderId: string,
  accountId: string,
): Promise<CreatePixResult> {
  const { data: order, error } = await db
    .from('orders')
    .select('*')
    .eq('id', orderId)
    .eq('account_id', accountId)
    .maybeSingle()
  if (error || !order) throw new Error('Pedido não encontrado.')
  if (order.status === 'paid') throw new Error('Pedido já está pago.')
  if (order.status === 'cancelled') throw new Error('Pedido cancelado.')

  if (order.payment_id && order.checkout_url) {
    const { data: existing } = await db
      .from('pix_payments')
      .select('id, provider_billing_id, checkout_url, qr_code_text, qr_code_url, status')
      .eq('id', order.payment_id)
      .maybeSingle()
    if (existing && existing.status !== 'PAID') {
      return {
        orderId,
        paymentId: existing.id,
        providerBillingId: existing.provider_billing_id,
        checkoutUrl: existing.checkout_url,
        qrCodeText: existing.qr_code_text,
        qrCodeUrl: existing.qr_code_url,
        configured: true,
      }
    }
  }

  if (!process.env.ABACATEPAY_API_KEY) {
    return {
      orderId,
      paymentId: null,
      providerBillingId: null,
      checkoutUrl: null,
      qrCodeText: null,
      qrCodeUrl: null,
      configured: false,
      warning: 'ABACATEPAY_API_KEY não configurada.',
    }
  }

  const { createPixBilling } = await import('@/lib/payments/abacatepay')
  const billing = await createPixBilling({
    amountCents: Number(order.total_cents),
    description: order.number
      ? `Pedido ${order.number}`
      : `Pedido ${String(order.id).slice(0, 8)}`,
    metadata: {
      order_id: String(order.id),
      account_id: accountId,
      ...(order.conversation_id ? { conversation_id: String(order.conversation_id) } : {}),
      ...(order.contact_id ? { contact_id: String(order.contact_id) } : {}),
    },
  })

  const { data: payment, error: paymentError } = await db
    .from('pix_payments')
    .insert({
      account_id: accountId,
      contact_id: order.contact_id,
      provider: billing.provider,
      provider_billing_id: billing.providerBillingId,
      status: billing.status,
      amount_cents: billing.amountCents,
      currency: billing.currency,
      checkout_url: billing.checkoutUrl,
      qr_code_text: billing.qrCodeText,
      qr_code_url: billing.qrCodeUrl,
      metadata: { order_id: order.id },
    })
    .select('id')
    .single()
  if (paymentError) throw new Error(paymentError.message)

  await db
    .from('orders')
    .update({
      provider: billing.provider,
      provider_billing_id: billing.providerBillingId,
      payment_id: payment.id,
      checkout_url: billing.checkoutUrl,
    })
    .eq('id', order.id)
    .eq('account_id', accountId)

  return {
    orderId,
    paymentId: payment.id,
    providerBillingId: billing.providerBillingId,
    checkoutUrl: billing.checkoutUrl,
    qrCodeText: billing.qrCodeText,
    qrCodeUrl: billing.qrCodeUrl,
    configured: true,
  }
}

export interface MarkOrderPaidResult {
  statusChanged: boolean
  order: Record<string, unknown> | null
}

/**
 * Idempotent payment confirmation. Marks the order paid, flips the linked
 * deal to won (the DB trigger snapshots attribution) and records revenue
 * exactly once per provider event.
 */
export async function markOrderPaid(
  db: SupabaseClient,
  input: {
    orderId: string
    providerEventId: string
    providerPaymentId?: string | null
    amountCents?: number | null
    occurredAt?: string | null
  },
): Promise<MarkOrderPaidResult> {
  const { data: order } = await db
    .from('orders')
    .select('*')
    .eq('id', input.orderId)
    .maybeSingle()
  if (!order) return { statusChanged: false, order: null }

  const { data: updated } = await db
    .from('orders')
    .update({ status: 'paid', paid_at: input.occurredAt ?? new Date().toISOString() })
    .eq('id', input.orderId)
    .neq('status', 'paid')
    .select('id')

  if (order.deal_id) {
    await db
      .from('deals')
      .update({ status: 'won' })
      .eq('id', order.deal_id)
      .eq('account_id', order.account_id)
  }

  const { recordAttributionRevenue } = await import('@/lib/attribution')
  await recordAttributionRevenue(db, {
    accountId: order.account_id as string,
    dealId: (order.deal_id as string | null) ?? null,
    contactId: (order.contact_id as string | null) ?? null,
    orderId: order.id as string,
    paymentId: (order.payment_id as string | null) ?? null,
    provider: (order.provider as string | null) ?? 'manual',
    providerEventId: input.providerEventId,
    providerPaymentId: input.providerPaymentId ?? null,
    amountCents: input.amountCents ?? Number(order.total_cents ?? 0),
    currency: (order.currency as string | null) ?? 'BRL',
    occurredAt: input.occurredAt ?? undefined,
  })

  return {
    statusChanged: Boolean(updated?.length),
    order: { ...order, status: 'paid' },
  }
}
