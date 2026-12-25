import { describe, expect, it } from 'vitest'
import { refundAfterReturn, refundMethodOf, refundTable, returnReason } from '@/lib/sales/returns'

const sale = { totalMinor: 30_000, discountMinor: 0 }
const chair = { id: 'a', quantity: 1, returnedQty: 0, unitPriceMinor: 10_000, discountMinor: 0 }
const lamps = { id: 'b', quantity: 4, returnedQty: 0, unitPriceMinor: 5_000, discountMinor: 0 }
const paid = (n: number, method = 'cash' as const, at = '2026-12-01T10:00:00Z') => ({ amountMinor: n, method, at })

describe('refund on a shop return', () => {
  it('refunds what was paid for the units that came back', () => {
    expect(refundAfterReturn(sale, [chair, lamps], [paid(30_000)], 'a', 1)).toBe(10_000)
    expect(refundTable(sale, [chair, lamps], [paid(30_000)], 'b')).toEqual([5_000, 10_000, 15_000, 20_000])
  })
  it('owes nothing on an unpaid sale, and only the excess over a deposit', () => {
    expect(refundAfterReturn(sale, [chair, lamps], [], 'a', 1)).toBe(0)
    expect(refundAfterReturn(sale, [chair, lamps], [paid(25_000)], 'a', 1)).toBe(5_000)
  })
  it('is net of the sale discount, and counts a refund already recorded', () => {
    const disc = { totalMinor: 9_000, discountMinor: 1_000 }
    const line = { ...chair, discountMinor: 1_000 }
    expect(refundAfterReturn(disc, [line], [paid(9_000)], 'a', 1)).toBe(9_000)
    expect(refundAfterReturn(disc, [line], [paid(9_000), paid(-9_000)], 'a', 1)).toBe(0)
  })
  it('does not sweep an earlier return whose money was kept into this one', () => {
    expect(refundAfterReturn(sale, [{ ...chair, returnedQty: 1 }, lamps], [paid(30_000)], 'b', 1)).toBe(5_000)
  })
  it('never returns more units than the customer has', () => {
    expect(refundAfterReturn(sale, [chair, { ...lamps, returnedQty: 3 }], [paid(30_000)], 'b', 5)).toBe(5_000)
  })
})

describe('refund method and reason', () => {
  it('goes back the way the newest payment came, else cash', () => {
    expect(refundMethodOf([paid(100, 'cash', '2026-12-01T10:00:00Z'), { amountMinor: 200, method: 'card', at: '2026-12-02T10:00:00Z' }])).toBe('card')
    expect(refundMethodOf([])).toBe('cash')
  })
  it('needs a chip or at least three characters', () => {
    expect(returnReason('פגם או נזק', '')).toBe('פגם או נזק')
    expect(returnReason('פגם או נזק', 'רגל שבורה')).toBe('פגם או נזק: רגל שבורה')
    expect(returnReason('אחר', 'צבע')).toBe('צבע')
    expect(returnReason('אחר', '')).toBeNull()
    expect(returnReason(null, 'אב')).toBeNull()
  })
})
