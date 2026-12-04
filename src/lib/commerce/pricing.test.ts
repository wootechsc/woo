import { describe, expect, it } from 'vitest'
import { computeTotals, formatCents, lineTotalCents } from './pricing'

describe('commerce pricing', () => {
  it('rounds fractional quantities to the nearest cent', () => {
    expect(lineTotalCents({ quantity: 1.5, unitPriceCents: 999 })).toBe(1499)
    expect(lineTotalCents({ quantity: 3, unitPriceCents: 2500 })).toBe(7500)
  })

  it('computes subtotal, discount and total', () => {
    const totals = computeTotals(
      [
        { quantity: 2, unitPriceCents: 1000 },
        { quantity: 1, unitPriceCents: 450 },
      ],
      200,
    )
    expect(totals).toEqual({
      subtotalCents: 2450,
      discountCents: 200,
      totalCents: 2250,
    })
  })

  it('never lets a discount exceed the subtotal', () => {
    const totals = computeTotals([{ quantity: 1, unitPriceCents: 500 }], 100000)
    expect(totals.discountCents).toBe(500)
    expect(totals.totalCents).toBe(0)
  })

  it('ignores negative discounts', () => {
    const totals = computeTotals([{ quantity: 1, unitPriceCents: 500 }], -300)
    expect(totals.discountCents).toBe(0)
    expect(totals.totalCents).toBe(500)
  })

  it('rejects non-positive quantities and invalid prices', () => {
    expect(() => lineTotalCents({ quantity: 0, unitPriceCents: 100 })).toThrow()
    expect(() => lineTotalCents({ quantity: 1, unitPriceCents: -1 })).toThrow()
  })

  it('formats cents as BRL', () => {
    expect(formatCents(12345)).toContain('123,45')
  })
})
