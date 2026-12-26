import { describe, expect, it } from 'vitest'
import { daysOnFloor, isPriceDrop, priceDrops, slowMovers, tagPrice } from '@/lib/inventory/slow-movers'
import type { Item } from '@/lib/ops/types'

const now = Date.parse('2026-12-26T12:00:00Z')
const ago = (d: number) => new Date(now - d * 86_400_000).toISOString()
const item = (id: string, days: number, o: Partial<Item> = {}) =>
  ({ id, sku: `JAS-${id}`, title: id, status: 'in_storage', quantity: 1, priceMinor: 10000, locationId: null, createdAt: ago(days), ...o }) as unknown as Item
const locations = [{ id: 'w', name: 'בית מלאכה' }, { id: 's', name: 'חנות' }]

describe('slowMovers', () => {
  const items = [
    item('a', 40),
    item('b', 120, { status: 'listed' }),
    item('c', 80, { locationId: 's' }),
    item('d', 200, { locationId: 'w' }),
    item('e', 300, { status: 'sold' }),
    item('f', 300, { status: 'reserved' }),
    item('g', 100, { quantity: 0 }),
    item('h', 10),
  ]
  it('lists floor items at least N days old, oldest first', () => {
    expect(slowMovers(items, locations, { minDays: 60, now }).map((r) => r.item.id)).toEqual(['b', 'c'])
    expect(slowMovers(items, locations, { minDays: 30, now }).map((r) => [r.item.id, r.days])).toEqual([['b', 120], ['c', 80], ['a', 40]])
  })
  it('leaves out the workshop, sold, reserved and empty batches', () => {
    const ids = slowMovers(items, locations, { minDays: 0, now }).map((r) => r.item.id)
    for (const x of ['d', 'e', 'f', 'g']) expect(ids).not.toContain(x)
  })
  it('an unreadable date counts as new, never as old', () => {
    expect(daysOnFloor({ createdAt: 'nonsense' }, now)).toBe(0)
  })
})

describe('price drops', () => {
  it('rounds down to a tag price', () => {
    expect(tagPrice(17_900)).toBe(17_500) // ₪179 → ₪175 (₪5 steps)
    expect(tagPrice(43_200)).toBe(43_000) // ₪432 → ₪430 (₪10 steps)
    expect(tagPrice(134_000)).toBe(130_000) // ₪1,340 → ₪1,300 (₪50 steps)
  })
  it('offers 10/20/30% off, each a real drop', () => {
    expect(priceDrops(50_000)).toEqual([{ percent: 10, toMinor: 45_000 }, { percent: 20, toMinor: 40_000 }, { percent: 30, toMinor: 35_000 }])
    expect(priceDrops(25_000).map((d) => d.toMinor)).toEqual([22_000, 20_000, 17_500]) // ₪225 is in ₪10 steps → ₪220
  })
  it('never offers the same price twice, zero, or nothing without a price', () => {
    expect(priceDrops(600).map((d) => d.toMinor)).toEqual([500]) // ₪6: only ₪5 is a tag price below it
    expect(priceDrops(400)).toEqual([]) // ₪4: nothing above zero
    expect(priceDrops(null)).toEqual([])
  })
  it('the server accepts any lower whole price, nothing else', () => {
    expect(isPriceDrop(10_000, 9_000)).toBe(true)
    expect(isPriceDrop(10_000, 10_000)).toBe(false)
    expect(isPriceDrop(10_000, 12_000)).toBe(false)
    expect(isPriceDrop(10_000, 0)).toBe(false)
    expect(isPriceDrop(null, 100)).toBe(false)
    expect(isPriceDrop(10_000, 99.5)).toBe(false)
  })
})
