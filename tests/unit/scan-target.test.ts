import { describe, expect, it } from 'vitest'
import { scanDestination } from '@/lib/inventory/scan-target'

const item = (status: string, quantity = 1) => ({ id: 'i1', status, quantity }) as never

describe('scanDestination', () => {
  it('in shop mode a sellable item goes straight to checkout for someone who may sell', () => {
    expect(scanDestination(item('in_storage'), { shop: true, canSell: true })).toBe('/shop/sell?item=i1')
    expect(scanDestination(item('listed'), { shop: true, canSell: true })).toBe('/shop/sell?item=i1')
  })
  it('sold, held or empty items, or a person who may not sell, open the item page', () => {
    expect(scanDestination(item('sold'), { shop: true, canSell: true })).toBe('/shop/items/i1')
    expect(scanDestination(item('reserved'), { shop: true, canSell: true })).toBe('/shop/items/i1')
    expect(scanDestination(item('in_storage', 0), { shop: true, canSell: true })).toBe('/shop/items/i1')
    expect(scanDestination(item('in_storage'), { shop: true, canSell: false })).toBe('/shop/items/i1')
  })
  it('outside shop mode the console item page', () => {
    expect(scanDestination(item('in_storage'), { shop: false, canSell: true })).toBe('/inventory/i1')
  })
})
