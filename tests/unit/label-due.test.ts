import { describe, expect, it } from 'vitest'
import { labelsDue } from '@/lib/inventory/label-due'
import type { Item } from '@/lib/ops/types'

const item = (id: string, sku: string, priceMinor: number | null, status = 'in_storage') => ({ id, sku, priceMinor, status, title: sku }) as unknown as Item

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
