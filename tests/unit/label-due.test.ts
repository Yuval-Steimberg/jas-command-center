import { describe, expect, it } from 'vitest'
import { labelCoverage, labelsDue } from '@/lib/inventory/label-due'
import type { Item } from '@/lib/ops/types'

const item = (id: string, sku: string, priceMinor: number | null, status = 'in_storage', quantity = 1) => ({ id, sku, priceMinor, status, quantity, title: sku }) as unknown as Item

describe('labelsDue', () => {
  const items = [item('a', 'JAS-0003', 10000), item('b', 'JAS-0001', 5000), item('c', 'JAS-0002', 7000), item('d', 'JAS-0004', 9000, 'sold'), item('e', 'JAS-0005', null), item('f', 'JAS-0006', 3000, 'listed')]
  it('lists never-printed and changed-price items on the floor, in code order', () => {
    const r = labelsDue(items, [{ itemId: 'a', priceMinor: 10000, printedAt: '2026-12-01' }, { itemId: 'c', priceMinor: 6000, printedAt: '2026-12-01' }])
    expect(r.never.map((x) => x.item.id)).toEqual(['b', 'f'])
    expect(r.price.map((x) => x.item.id)).toEqual(['c'])
    expect(r.price[0]!.reason).toEqual({ kind: 'price', printedMinor: 6000, printedAt: '2026-12-01' })
  })
  it('skips sold items and items without a price', () => {
    const r = labelsDue(items, [])
    expect(r.never.map((x) => x.item.id)).not.toContain('d')
    expect(r.never.map((x) => x.item.id)).not.toContain('e')
  })
  it('a label printed without a price is due once a price is set', () => {
    const r = labelsDue([item('a', 'JAS-1', 100)], [{ itemId: 'a', priceMinor: null, printedAt: 'x' }])
    expect(r.price).toHaveLength(1)
  })
})

describe('labelCoverage', () => {
  it('splits the whole stock into four groups that add up to it, in items and in units', () => {
    const items = [
      item('a', 'JAS-1', 10000),
      item('b', 'JAS-2', 5000, 'listed', 3),
      item('c', 'JAS-3', 7000),
      item('d', 'JAS-4', 9000, 'sold'),
      item('e', 'JAS-5', null, 'in_storage', 2),
      item('f', 'JAS-6', 3000, 'reserved'),
      item('g', 'JAS-7', 3000, 'in_storage', 0),
    ]
    const c = labelCoverage(items, [{ itemId: 'a', priceMinor: 10000, printedAt: 'x' }, { itemId: 'c', priceMinor: 6000, printedAt: 'x' }])
    expect(c.total).toEqual({ items: 4, units: 7 })
    expect(c.current).toEqual({ items: 1, units: 1 })
    expect(c.price).toEqual({ items: 1, units: 1 })
    expect(c.never).toEqual({ items: 1, units: 3 })
    expect(c.noPrice).toEqual({ items: 1, units: 2 })
    const sum = (k: 'items' | 'units') => c.current[k] + c.price[k] + c.never[k] + c.noPrice[k]
    expect(sum('items')).toBe(c.total.items)
    expect(sum('units')).toBe(c.total.units)
  })
  it('due lists match the coverage counts (an item with no units is not due)', () => {
    const items = [item('a', 'JAS-1', 100), item('z', 'JAS-9', 100, 'in_storage', 0)]
    expect(labelsDue(items, []).never.map((x) => x.item.id)).toEqual(['a'])
    expect(labelCoverage(items, []).never.items).toBe(1)
  })
})

describe('labelWarnings', () => {
  it('flags ₪1 prices in stock and items no longer in stock, and nothing else', async () => {
    const { labelWarnings } = await import('@/lib/inventory/label-due')
    const w = labelWarnings([item('a', 'JAS-1', 100), item('b', 'JAS-2', 101), item('c', 'JAS-3', 5000, 'sold'), item('d', 'JAS-4', null)])
    expect(w.placeholder.map((i) => i.id)).toEqual(['a'])
    expect(w.notInStock.map((i) => i.id)).toEqual(['c'])
  })
})
