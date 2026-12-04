export interface PricedLine {
  quantity: number
  unitPriceCents: number
}

export interface ProposalTotals {
  subtotalCents: number
  discountCents: number
  totalCents: number
}

export function lineTotalCents(line: PricedLine): number {
  const quantity = Number(line.quantity)
  const unit = Math.round(Number(line.unitPriceCents))
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error('Quantidade inválida')
  }
  if (!Number.isInteger(unit) || unit < 0) {
    throw new Error('Preço unitário inválido')
  }
  return Math.round(quantity * unit)
}

/**
 * Server-side totals. Discount is clamped to the subtotal so a bad client
 * payload can never produce a negative charge.
 */
export function computeTotals(
  lines: PricedLine[],
  discountCents = 0,
): ProposalTotals {
  const subtotal = lines.reduce((sum, line) => sum + lineTotalCents(line), 0)
  const requestedDiscount = Math.round(Number(discountCents) || 0)
  const discount = Math.min(Math.max(requestedDiscount, 0), subtotal)
  return {
    subtotalCents: subtotal,
    discountCents: discount,
    totalCents: subtotal - discount,
  }
}

export function formatCents(cents: number, currency = 'BRL'): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency,
  }).format((Number(cents) || 0) / 100)
}
