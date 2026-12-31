import { describe, expect, it } from 'vitest'
import { checkWanted, colourFamily, isLive, keywords, matchAll, matchReason, offerLink, offerText, requestsFor, type WantedInput, type WantedOffer, type WantedRequest } from '@/lib/wanted/model'
import type { Item } from '@/lib/ops/types'

const now = Date.parse('2026-12-31T12:00:00Z')
const req = (id: string, o: Partial<WantedRequest> = {}): WantedRequest => ({
  id, contactId: 'c1', what: 'שידה', category: null, colour: null, maxPriceMinor: null, notes: null, consentAt: '2026-12-01T00:00:00Z', consentBy: 's@x', status: 'open', closeReason: null,
  expiresAt: '2027-03-01T00:00:00Z', createdBy: 's@x', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', ...o,
})
const item = (id: string, o: Partial<Item> = {}) =>
  ({ id, sku: `JAS-${id}`, title: 'פריט', description: null, category: null, material: null, colors: null, priceMinor: 50000, status: 'in_storage', quantity: 1, createdAt: '2026-12-20T00:00:00Z', ...o }) as Item

describe('keywords', () => {
  it('drops colours, sizes and fillers, and stems construct forms', () => {
    expect(keywords('שידה ירוקה גדולה עם מגירות')).toEqual(['שיד', 'מגירות'])
    expect(keywords('כורסא')).toEqual(['כורס'])
  })
  it('keeps wood and glass as words (material, not colour)', () => {
    expect(keywords('שולחן עץ')).toContain('עץ')
    expect(keywords('ויטרינה זכוכית')).toContain('זכוכית')
  })
  it('strips a prefix letter from long words', () => {
    expect(keywords('ושולחן')).toEqual(['שולחן'])
  })
})

describe('colourFamily', () => {
  it('maps spellings to the family, unknown to null', () => {
    expect(colourFamily('ירוקה')).toBe('ירוק')
    expect(colourFamily('Green')).toBe('ירוק')
    expect(colourFamily('משהו')).toBeNull()
    expect(colourFamily('')).toBeNull()
  })
})

describe('matchReason', () => {
  it('finds the request word in the title (construct form)', () => {
    expect(matchReason(req('r'), item('a', { title: 'שידת מגירות מעץ' }))).toEqual(['״שידה״'])
  })
  it('does not match an unrelated item', () => {
    expect(matchReason(req('r'), item('a', { title: 'כיסא בר' }))).toBeNull()
  })
  it('category, when chosen, decides instead of the words', () => {
    const r = req('r', { what: 'משהו לכניסה', category: 'קונסולה' })
    expect(matchReason(r, item('a', { title: 'שולחן צר', category: 'קונסולה' }))).toEqual(['קונסולה'])
    expect(matchReason(r, item('b', { title: 'קונסולה', category: 'שידה' }))).toBeNull()
  })
  it('colour must be one of the item colours', () => {
    const r = req('r', { colour: 'ירוק' })
    expect(matchReason(r, item('a', { title: 'שידה', colors: 'חום, ירוק זית' }))).toEqual(['״שידה״', 'ירוק'])
    expect(matchReason(r, item('b', { title: 'שידה', colors: 'חום' }))).toBeNull()
    expect(matchReason(r, item('c', { title: 'שידה', colors: null }))).toBeNull()
  })
  it('price ceiling', () => {
    const r = req('r', { maxPriceMinor: 80000 })
    expect(matchReason(r, item('a', { title: 'שידה', priceMinor: 90000 }))).toBeNull()
    expect(matchReason(r, item('b', { title: 'שידה', priceMinor: 80000 }))).not.toBeNull()
    // No price yet: the seller decides.
    expect(matchReason(r, item('c', { title: 'שידה', priceMinor: null }))).toEqual(['״שידה״'])
  })
  it('only items a customer could buy now', () => {
    for (const status of ['sold', 'reserved', 'delivered', 'donated'] as const) expect(matchReason(req('r'), item('a', { title: 'שידה', status }))).toBeNull()
    expect(matchReason(req('r'), item('a', { title: 'שידה', status: 'listed' }))).not.toBeNull()
    expect(matchReason(req('r'), item('a', { title: 'שידה', quantity: 0 }))).toBeNull()
  })
})

describe('matchAll / requestsFor', () => {
  const items = [item('old', { title: 'שידה', createdAt: '2026-12-01T00:00:00Z' }), item('new', { title: 'שידה', createdAt: '2026-12-30T00:00:00Z' }), item('x', { title: 'מנורה' })]
  it('lists fresh matches newest first and leaves out what was offered or ruled out', () => {
    const offers: WantedOffer[] = [{ wantedId: 'r', itemId: 'old', kind: 'sent', at: '', byEmail: '' }]
    const [m] = matchAll([req('r')], items, offers, now)
    expect(m!.fresh.map((f) => f.item.id)).toEqual(['new'])
    expect(m!.sent).toBe(1)
    expect(matchAll([req('r')], items, [...offers, { wantedId: 'r', itemId: 'new', kind: 'dismissed', at: '', byEmail: '' }], now)[0]!.fresh).toEqual([])
  })
  it('closed and expired requests match nothing', () => {
    expect(matchAll([req('c', { status: 'closed' }), req('e', { expiresAt: '2026-12-30T00:00:00Z' })], items, [], now)).toEqual([])
    expect(isLive(req('e', { expiresAt: '2026-12-30T00:00:00Z' }), now)).toBe(false)
  })
  it('requestsFor: one item, the live requests it fits', () => {
    const rs = [req('a'), req('b', { what: 'מנורה' }), req('c', { status: 'closed' })]
    expect(requestsFor(items[1]!, rs, [], now).map((h) => h.request.id)).toEqual(['a'])
    expect(requestsFor(items[1]!, rs, [{ wantedId: 'a', itemId: 'new', kind: 'sent', at: '', byEmail: '' }], now)).toEqual([])
  })
})

describe('offer message', () => {
  it('is warm, has no emoji or exclamation mark, names the item and how to stop', () => {
    const t = offerText({ what: 'שידה ירוקה' }, 'דנה כהן', { title: 'שידת מגירות', sku: 'JAS-0201', priceMinor: 65000 })
    expect(t).toContain('שלום דנה')
    expect(t).toContain('שידה ירוקה')
    expect(t).toContain('JAS-0201')
    expect(t).toContain('650')
    expect(t).toContain('נוריד את הבקשה')
    expect(t).not.toMatch(/!|\p{Extended_Pictographic}/u)
  })
  it('opens wa.me with the text, mobiles only', () => {
    expect(offerLink('050-123-4567', 'שלום')).toBe(`https://wa.me/972501234567?text=${encodeURIComponent('שלום')}`)
    expect(offerLink('03-1234567', 'שלום')).toBeNull()
    expect(offerLink(null, 'שלום')).toBeNull()
  })
})

describe('checkWanted', () => {
  const ok: WantedInput = { name: 'דנה', phone: '0501234567', what: 'שידה', category: null, colour: null, maxPriceMinor: null, notes: null, days: 90, consent: true }
  it('accepts a complete request', () => expect(checkWanted(ok)).toBeNull())
  it('refuses without consent', () => expect(checkWanted({ ...ok, consent: false })).toMatch(/הסכמ/))
  it('refuses a landline', () => expect(checkWanted({ ...ok, phone: '03-1234567' })).toMatch(/נייד/))
  it('refuses a request with nothing to match on', () => expect(checkWanted({ ...ok, what: 'ירוק גדול' })).toMatch(/קטגוריה/))
  it('a category alone is enough', () => expect(checkWanted({ ...ok, what: 'ירוק גדול', category: 'שידה' })).toBeNull())
})
