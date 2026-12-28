import { describe, expect, it } from 'vitest'
import { parseRefundResponse, planGrowRefund, refundForm, refundMode, refundedByCharge } from '@/lib/payments/grow-refund'

const charge = (over: Record<string, unknown> = {}) => ({ id: 'c1', status: 'paid', paidMinor: 50000, transactionId: 'T-1', paidAt: '2026-12-20T10:00:00Z', raw: { transactionToken: 'tok' }, ...over })
const today = new Date('2026-12-20T15:00:00Z')
const tomorrow = new Date('2026-12-21T08:00:00Z')

describe('when Grow can refund', () => {
  it('a full refund any day, a partial one only from the next Israeli day', () => {
    expect(planGrowRefund([charge()], {}, 50000, today)).toMatchObject({ ok: true, chargeId: 'c1', full: true })
    expect(planGrowRefund([charge()], {}, 20000, today)).toMatchObject({ ok: false, reason: 'partial_same_day' })
    expect(planGrowRefund([charge()], {}, 20000, tomorrow)).toMatchObject({ ok: true, full: false })
    // 23:30 in Israel is still the same day although it is the next UTC day.
    expect(planGrowRefund([charge({ paidAt: '2026-12-20T21:30:00Z' })], {}, 20000, new Date('2026-12-20T21:45:00Z'))).toMatchObject({ ok: false, reason: 'partial_same_day' })
  })
  it('subtracts what the charge already gave back; the rest of it is a partial refund', () => {
    expect(planGrowRefund([charge()], { c1: 20000 }, 40000, tomorrow)).toMatchObject({ ok: false, reason: 'too_much' })
    expect(planGrowRefund([charge()], { c1: 20000 }, 30000, today)).toMatchObject({ ok: false, reason: 'partial_same_day' })
  })
  it('needs a paid card charge with a transaction token', () => {
    expect(planGrowRefund([], {}, 100)).toMatchObject({ ok: false, reason: 'no_card_charge' })
    expect(planGrowRefund([charge({ status: 'sent' })], {}, 100)).toMatchObject({ ok: false, reason: 'no_card_charge' })
    expect(planGrowRefund([charge({ raw: { transactionId: 'T-1' } })], {}, 50000)).toMatchObject({ ok: false, reason: 'no_token' })
  })
})

describe('the call', () => {
  it('sends the transaction and the sum in shekels', () => {
    const f = Object.fromEntries(refundForm({ userId: 'u', apiKey: null, pageCode: 'p' }, { transactionId: 'T', transactionToken: 'k', refundMinor: 12050 }))
    expect(f).toEqual({ userId: 'u', pageCode: 'p', transactionId: 'T', transactionToken: 'k', refundSum: '120.50' })
  })
  it('reads success and refusal, wrapped or not', () => {
    expect(parseRefundResponse({ status: 1, data: { refundId: 9 } })).toEqual({ ok: true, refundId: '9' })
    expect(parseRefundResponse([{ status: '0', err: { message: 'no balance' } }])).toEqual({ ok: false, message: 'no balance' })
    expect(parseRefundResponse(null)).toMatchObject({ ok: false })
  })
  it('mode defaults to off, and counts earlier Grow refunds per charge', () => {
    expect(refundMode(undefined)).toBe('off')
    expect(refundMode('yes')).toBe('off')
    expect(refundMode('test')).toBe('test')
    expect(refundedByCharge([{ amountMinor: -1000, requestId: 'growrefund:c1:a' }, { amountMinor: -500, requestId: 'growrefund:c1:b' }, { amountMinor: -700, requestId: 'x:c1' }])).toEqual({ c1: 1500 })
  })
})
