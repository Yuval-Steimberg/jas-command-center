import { describe, expect, it } from 'vitest'
import { classifyCountScan, countResult, expectedIn, type CountItem } from '@/lib/inventory/stock-count'

const it_ = (id: string, sku: string, status: string, locationId: string | null, previousSku: string | null = null): CountItem => ({ id, sku, previousSku, title: sku, status, locationId })
const all = [
  it_('11111111-1111-1111-1111-111111111111', 'JAS-0001', 'in_storage', 'shop'),
  it_('22222222-2222-2222-2222-222222222222', 'JAS-0002', 'listed', 'shop'),
  it_('33333333-3333-3333-3333-333333333333', 'JAS-0003', 'in_storage', 'store'),
  it_('44444444-4444-4444-4444-444444444444', 'JAS-0004', 'sold', 'shop'),
  it_('55555555-5555-5555-5555-555555555555', 'JAS-0137', 'reserved', 'shop', 'JAS-000005'),
]

describe('stock count', () => {
  it('expects items on the floor in the chosen place only', () => {
    expect(expectedIn(all, 'shop').map((i) => i.sku)).toEqual(['JAS-0001', 'JAS-0002', 'JAS-0137'])
    expect(expectedIn(all, null)).toHaveLength(4)
  })
  it('classifies each scan, Hebrew keyboard and old codes included', () => {
    const exp = new Set(expectedIn(all, 'shop').map((i) => i.id))
    expect(classifyCountScan('JAS-0001', all, exp, []).kind).toBe('found')
    expect(classifyCountScan('חשד-0001', all, exp, []).kind).toBe('found')
    expect(classifyCountScan('JAS-0001', all, exp, [all[0]!.id]).kind).toBe('again')
    expect(classifyCountScan('JAS-0003', all, exp, []).kind).toBe('elsewhere')
    expect(classifyCountScan('JAS-0004', all, exp, []).kind).toBe('not_on_floor')
    expect(classifyCountScan('JAS-000005', all, exp, []).kind).toBe('found')
    expect(classifyCountScan('JAS-9999', all, exp, []).kind).toBe('unknown')
  })
  it('splits the result into found, missing, elsewhere and not on the floor', () => {
    const r = countResult(all, 'shop', [all[0]!.id, all[2]!.id, all[3]!.id])
    expect(r.found.map((i) => i.sku)).toEqual(['JAS-0001'])
    expect(r.missing.map((i) => i.sku)).toEqual(['JAS-0002', 'JAS-0137'])
    expect(r.elsewhere.map((i) => i.sku)).toEqual(['JAS-0003'])
    expect(r.notOnFloor.map((i) => i.sku)).toEqual(['JAS-0004'])
  })
})
