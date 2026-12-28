import { describe, expect, it } from 'vitest'
import { BASKET_TTL_MS, mergeBasket, nextFreeKey, readBasket, soldThisBasket } from '@/lib/sales/saved-basket'

const l = (key: string, over: Record<string, unknown> = {}) => ({ key, qty: 1, price: '10', fulfilment: 'pickup', address: '', date: '', window: '', ...over })

describe('the shop basket kept between scans', () => {
  it('restores a fresh basket and forgets an old or broken one', () => {
    const now = 1_000_000_000
    const raw = (at: number, lines: unknown[]) => JSON.stringify({ at, lines })
    expect(readBasket(raw(now - 60_000, [l('a')]), now)).toHaveLength(1)
    expect(readBasket(raw(now - BASKET_TTL_MS - 1, [l('a')]), now)).toEqual([])
    expect(readBasket('{nope', now)).toEqual([])
    expect(readBasket(null, now)).toEqual([])
    // A free key without its details (or the other way round) is dropped.
    expect(readBasket(raw(now, [l('free:1'), l('x', { free: { title: 't', category: 'כלי בית' } }), l('free:2', { free: { title: '', category: 'כלי בית' } })]), now).map((x) => x.key)).toEqual(['free:2'])
  })

  it('adds a scanned item to the basket once, and drops items no longer for sale', () => {
    const merged = mergeBasket([l('a'), l('gone'), l('free:1')], [l('b'), l('a')], (k) => k !== 'gone')
    expect(merged.map((x) => x.key)).toEqual(['a', 'free:1', 'b'])
  })

  it('clears only the basket that was sold', () => {
    const raw = JSON.stringify({ at: 1, requestId: 'r1', lines: [] })
    expect(soldThisBasket(raw, 'r1')).toBe(true)
    expect(soldThisBasket(raw, 'r2')).toBe(false)
    expect(soldThisBasket(null, 'r1')).toBe(false)
  })

  it('numbers typed lines', () => {
    expect(nextFreeKey([l('a'), l('free:2')])).toBe('free:3')
    expect(nextFreeKey([])).toBe('free:1')
  })
})
