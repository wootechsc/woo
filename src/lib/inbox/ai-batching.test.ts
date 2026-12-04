import { describe, it, expect } from 'vitest'
import {
  computeBatchDueAt,
  isEligibleInboundForAi,
  mergeEligibleMessageIds,
} from './ai-batching'

describe('isEligibleInboundForAi', () => {
  it('accepts a customer text message', () => {
    expect(
      isEligibleInboundForAi({ senderType: 'customer', text: 'Oi' }),
    ).toBe(true)
  })

  it('accepts an audio message that may carry a transcript', () => {
    expect(
      isEligibleInboundForAi({
        senderType: 'customer',
        contentType: 'audio',
        text: null,
      }),
    ).toBe(true)
  })

  it('rejects echoes, groups, statuses and empty text', () => {
    expect(isEligibleInboundForAi({ fromMe: true, text: 'oi' })).toBe(false)
    expect(isEligibleInboundForAi({ isGroup: true, text: 'oi' })).toBe(false)
    expect(
      isEligibleInboundForAi({ senderType: 'system', text: 'oi' }),
    ).toBe(false)
    expect(
      isEligibleInboundForAi({ contentType: 'reaction', text: '👍' }),
    ).toBe(false)
    expect(isEligibleInboundForAi({ senderType: 'customer', text: '   ' })).toBe(
      false,
    )
  })
})

describe('mergeEligibleMessageIds', () => {
  it('preserves order and drops duplicates from replayed webhooks', () => {
    expect(
      mergeEligibleMessageIds(['m1', 'm2'], 'm2'),
    ).toEqual(['m1', 'm2'])
    expect(
      mergeEligibleMessageIds(['m1'], 'm2'),
    ).toEqual(['m1', 'm2'])
    expect(mergeEligibleMessageIds([], 'm1')).toEqual(['m1'])
    expect(mergeEligibleMessageIds(['m1', ''], '')).toEqual(['m1'])
  })
})

describe('computeBatchDueAt', () => {
  it('waits for the debounce window', () => {
    expect(
      computeBatchDueAt({
        firstMessageAt: 1_000,
        lastMessageAt: 2_000,
        now: 2_000,
        debounceMs: 8_000,
        maxWaitMs: 20_000,
      }),
    ).toBe(10_000)
  })

  it('never exceeds the hard max-wait ceiling', () => {
    expect(
      computeBatchDueAt({
        firstMessageAt: 1_000,
        lastMessageAt: 15_000,
        now: 15_000,
        debounceMs: 8_000,
        maxWaitMs: 20_000,
      }),
    ).toBe(21_000)
  })
})
