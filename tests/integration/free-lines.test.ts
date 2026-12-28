import { beforeEach, describe, expect, it } from 'vitest'
import { getOpsStore } from '@/lib/ops'
import { emptyData } from '@/lib/ops/memory'
import { getSalesStore } from '@/lib/sales/store'
import { createShopSale, returnSaleUnits } from '@/lib/sales/service'
import { FREE_NOTE } from '@/lib/sales/free-lines'

/**
 * Things without a code at the counter (yuval 2026-12-28): typed with a price, sold in the same basket as
 * labelled items, one total. Each becomes an item at the moment of sale, so the sale, a return and the
 * figures follow the usual path; a refused or repeated sale leaves nothing typed in stock.
 */
const actor = { email: 'seller@jas.test', name: 'Seller' }
const g = globalThis as unknown as { __ccOpsData?: ReturnType<typeof emptyData> }
beforeEach(() => {
  g.__ccOpsData = emptyData()
  for (const k of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'WEBSITE_URL', 'WEBSITE_COMMAND_CENTER_KEY']) delete process.env[k]
})

const labelled = () => getOpsStore().createItem({ title: 'כורסה', priceMinor: 50000, createdBy: actor.email }, { actorEmail: actor.email })
const mugs = { title: 'ספלים', category: 'כלי בית', quantity: 3, unitPriceMinor: 1500, fulfilment: 'pickup' as const }

describe('a basket with things that have no code', () => {
  it('sells a labelled item and typed homeware in one sale, one total, and the homeware leaves at once', async () => {
    const a = await labelled()
    const r = await createShopSale({ contactId: null, note: null, lines: [{ itemId: a.id, quantity: 1, unitPriceMinor: 50000, fulfilment: 'pickup' }], freeLines: [mugs, { title: '', category: 'כלי בית', quantity: 1, unitPriceMinor: 2000, fulfilment: 'pickup' }] }, 'req-free-1', actor)
    expect(r).toMatchObject({ ok: true })
    if (!r.ok) return
    expect(r.sale.totalMinor).toBe(50000 + 3 * 1500 + 2000)
    const detail = (await getSalesStore().getSale(r.sale.id))!
    expect(detail.lines).toHaveLength(3)
    const free = (await getOpsStore().listItems({ ids: detail.lines.map((l) => l.itemId).filter((id) => id !== a.id), limit: 5 }))
    expect(free.map((i) => i.title).sort()).toEqual(['ספלים', 'כלי בית'].sort())
    for (const i of free) expect(i).toMatchObject({ category: 'כלי בית', notes: FREE_NOTE, websiteWanted: false, status: 'delivered' })
    // The typed lines were handed over; the labelled pickup still waits for its customer, as before.
    const byItem = new Map(detail.lines.map((l) => [l.itemId, l]))
    expect(byItem.get(a.id)!.status).toBe('open')
    for (const i of free) expect(byItem.get(i.id)!.status).toBe('done')
  })

  it('sells typed lines alone', async () => {
    const r = await createShopSale({ contactId: null, note: null, lines: [], freeLines: [mugs] }, 'req-free-2', actor)
    expect(r).toMatchObject({ ok: true })
    if (r.ok) expect(r.sale.totalMinor).toBe(4500)
  })

  it('refuses a typed line without a price, and creates nothing', async () => {
    const r = await createShopSale({ contactId: null, note: null, lines: [], freeLines: [{ ...mugs, unitPriceMinor: 0 }] }, 'req-free-3', actor)
    expect(r).toMatchObject({ ok: false })
    expect(await getOpsStore().listItems({})).toHaveLength(0)
  })

  it('a refused sale leaves no typed item in stock', async () => {
    const a = await labelled()
    // Stale version: the sale is refused after the typed items were made.
    const r = await createShopSale({ contactId: null, note: null, lines: [{ itemId: a.id, version: a.version + 5, quantity: 1, unitPriceMinor: 50000, fulfilment: 'pickup' }], freeLines: [mugs] }, 'req-free-4', actor)
    expect(r).toMatchObject({ ok: false })
    const left = (await getOpsStore().listItems({})).filter((i) => i.id !== a.id)
    expect(left.every((i) => i.status === 'disposed')).toBe(true)
  })

  it('a repeated tap records one sale and no extra items', async () => {
    const input = { contactId: null, note: null, lines: [], freeLines: [mugs] }
    const one = await createShopSale(input, 'req-free-5', actor)
    const two = await createShopSale(input, 'req-free-5', actor)
    expect(two).toMatchObject({ ok: true, replay: true })
    expect(await getSalesStore().listSales()).toHaveLength(1)
    expect(await getOpsStore().listItems({})).toHaveLength(1)
    expect(one.ok).toBe(true)
  })

  it('a typed line can be returned like any other', async () => {
    const r = await createShopSale({ contactId: null, note: null, lines: [], freeLines: [mugs] }, 'req-free-6', actor)
    if (!r.ok) throw new Error(r.message)
    const line = (await getSalesStore().getSale(r.sale.id))!.lines[0]!
    const back = await returnSaleUnits(line.id, 1, 0, null, 'שבור', actor)
    expect(back).toMatchObject({ ok: true })
    expect(await getOpsStore().getItem(line.itemId)).toMatchObject({ quantity: 1 })
  })
})
