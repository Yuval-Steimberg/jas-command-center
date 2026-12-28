import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fakeServer, resetSourceCache } from './fake-server'
import { getOpsStore } from '@/lib/ops'
import { emptyData } from '@/lib/ops/memory'
import { getSalesStore } from '@/lib/sales/store'
import { createShopSale } from '@/lib/sales/service'
import { hideWebsiteProducts } from '@/lib/inventory/service'

/**
 * The website's stock is the one claim the shop and the website both take with
 * a compare-and-set. A piece the website already sold (its order not yet in
 * inventory) must be refused at the counter, with nothing written anywhere;
 * so must a piece someone is paying for online, and a sale while the website
 * cannot be reached.
 */
const actor = { email: 'seller@jas.test', name: 'Seller' }
const g = globalThis as unknown as { __ccOpsData?: ReturnType<typeof emptyData> }
type Product = { id: number; quantity: number; in_stock: boolean; published: boolean; updated_at: string }

let closers: (() => Promise<void>)[] = []
beforeEach(() => {
  resetSourceCache()
  g.__ccOpsData = emptyData()
  for (const k of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'WEBSITE_URL', 'WEBSITE_COMMAND_CENTER_KEY']) delete process.env[k]
})
afterEach(async () => {
  await Promise.all(closers.map((c) => c()))
  closers = []
})

/** true = a website with the one-call `stock-take`; false = an older one (read + `stock-set`). */
let TAKE = false

async function website(products: Product[], opts: { paying?: number[] } = {}) {
  const map = new Map(products.map((p) => [p.id, p]))
  const writes: string[] = []
  const stockCalls: string[] = []
  const full = (p: Product) => ({ ...p, slug: `p-${p.id}`, name_he: 'x', price: 500, name_en: null, original_price: null, featured: false, image_url: null, categories: null })
  const s = await fakeServer((r: { body: string }) => {
    const b = JSON.parse(r.body) as Record<string, unknown>
    if (['products-list', 'stock-set', 'stock-take'].includes(String(b.action))) stockCalls.push(String(b.action))
    if (b.action === 'stock-take' && TAKE) {
      // The website's own rule (_stock.ts takeStock).
      const p = map.get(b.id as number)
      if (!p) return { status: 404, body: { error: 'no such product' } }
      const had = p.in_stock === false ? 0 : p.quantity
      if (b.need != null && had < (b.need as number)) return { status: 200, body: { product: p, had, now: had, short: true } }
      const now = b.units === 'all' ? 0 : had - Math.min(b.units as number, had)
      if (now === had) return { status: 200, body: { product: p, had, now, short: false } }
      if (opts.paying?.includes(p.id)) return { status: 409, body: { error: 'Someone is paying for this product on the website right now. Try again in 30 minutes, or once their payment has gone through.' } }
      writes.push(`stock:${String(b.id)}`)
      p.quantity = now
      p.in_stock = now > 0
      return { status: 200, body: { product: p, had, now, short: false } }
    }
    if (b.action === 'products-list') return { status: 200, body: { products: [...map.values()].filter((p) => !b.ids || (b.ids as number[]).includes(p.id)).map(full) } }
    if (b.action === 'orders-list') return { status: 200, body: { orders: [] } }
    if (b.action === 'stock-set') {
      writes.push(`stock:${String(b.id)}`)
      const p = map.get(b.id as number)!
      // The website's own rule (_stock.ts): a unit someone is paying for cannot be taken.
      if (opts.paying?.includes(p.id)) return { status: 409, body: { error: 'Someone is paying for this product on the website right now. Try again in 30 minutes, or once their payment has gone through.' } }
      if (p.quantity !== b.expectQuantity) return { status: 409, body: { error: 'The stock changed since it was loaded (a sale or another edit). Reload and try again.' } }
      p.quantity = b.quantity as number
      p.in_stock = p.quantity > 0
      p.updated_at = new Date().toISOString()
      return { status: 200, body: { product: { id: p.id, quantity: p.quantity, in_stock: p.in_stock, updated_at: p.updated_at } } }
    }
    if (b.action === 'product-update') {
      writes.push(`update:${String(b.id)}`)
      const p = map.get(b.id as number)!
      Object.assign(p, (b.patch as Partial<Product>) ?? {})
      p.updated_at = new Date().toISOString()
      return { status: 200, body: { product: full(p) } }
    }
    return { status: 400, body: { error: `unexpected ${String(b.action)}` } }
  })
  closers.push(s.close)
  process.env.WEBSITE_URL = s.url
  process.env.WEBSITE_COMMAND_CENTER_KEY = 'k'.repeat(40)
  return { map, writes, stockCalls }
}

const line = (itemId: string, quantity = 1) => ({ itemId, quantity, unitPriceMinor: 50000, fulfilment: 'pickup' as const })

for (const take of [false, true]) describe(`a piece cannot be sold twice, shop and website (${take ? 'one-call stock-take' : 'older website: read + stock-set'})`, () => {
  beforeEach(() => {
    TAKE = take
  })

  it(take ? 'takes the website stock in ONE call' : 'falls back to a read and a compare-and-set', async () => {
    const { stockCalls } = await website([{ id: 96, quantity: 1, in_stock: true, published: true, updated_at: '2026-12-01T00:00:00Z' }])
    const ops = getOpsStore()
    const chair = await ops.createItem({ title: 'כורסה', status: 'listed', websiteProductId: 96, priceMinor: 50000, createdBy: actor.email }, { actorEmail: actor.email })
    const r = await createShopSale({ contactId: null, note: null, lines: [line(chair.id)] }, `req-ds-calls-${take}`, actor)
    expect(r.ok, r.ok ? '' : r.message).toBe(true)
    expect(stockCalls).toEqual(take ? ['stock-take'] : ['stock-take', 'products-list', 'stock-set'])
  })

  it('refuses at the counter a piece the website already sold, and writes nothing', async () => {
    const { writes } = await website([{ id: 90, quantity: 0, in_stock: false, published: true, updated_at: '2026-12-01T00:00:00Z' }])
    const ops = getOpsStore()
    const chair = await ops.createItem({ title: 'כורסה', status: 'listed', websiteProductId: 90, priceMinor: 50000, createdBy: actor.email }, { actorEmail: actor.email })
    const r = await createShopSale({ contactId: null, note: null, lines: [line(chair.id)] }, 'req-ds-1', actor)
    expect(r.ok).toBe(false)
    expect(!r.ok && r.message).toMatch(/נמכר כבר באתר/)
    expect(await ops.getItem(chair.id)).toMatchObject({ status: 'listed', quantity: 1 })
    expect(await getSalesStore().listSales({})).toEqual([])
    expect(writes).toEqual([])
  })

  it('refuses units of a lot the website no longer has', async () => {
    const { map } = await website([{ id: 91, quantity: 1, in_stock: true, published: true, updated_at: '2026-12-01T00:00:00Z' }])
    const ops = getOpsStore()
    const lot = await ops.createItem({ title: 'כיסאות', kind: 'batch', quantity: 3, status: 'listed', websiteProductId: 91, priceMinor: 9000, createdBy: actor.email }, { actorEmail: actor.email })
    const r = await createShopSale({ contactId: null, note: null, lines: [line(lot.id, 2)] }, 'req-ds-2', actor)
    expect(!r.ok && r.message).toMatch(/באתר נשארו רק 1/)
    expect(await ops.getItem(lot.id)).toMatchObject({ status: 'listed', quantity: 3 })
    expect(map.get(91)!.quantity).toBe(1)
  })

  it('refuses while someone is paying for it online, in Hebrew', async () => {
    await website([{ id: 92, quantity: 1, in_stock: true, published: true, updated_at: '2026-12-01T00:00:00Z' }], { paying: [92] })
    const ops = getOpsStore()
    const chair = await ops.createItem({ title: 'כורסה', status: 'listed', websiteProductId: 92, priceMinor: 50000, createdBy: actor.email }, { actorEmail: actor.email })
    const r = await createShopSale({ contactId: null, note: null, lines: [line(chair.id)] }, 'req-ds-3', actor)
    expect(!r.ok && r.message).toMatch(/מישהו משלם עליו באתר ממש עכשיו. נסו שוב בעוד 30 דקות/)
    expect(await ops.getItem(chair.id)).toMatchObject({ status: 'listed' })
  })

  it('refuses while the website cannot be reached', async () => {
    process.env.WEBSITE_URL = 'http://127.0.0.1:9'
    process.env.WEBSITE_COMMAND_CENTER_KEY = 'k'.repeat(40)
    const ops = getOpsStore()
    const chair = await ops.createItem({ title: 'כורסה', status: 'listed', websiteProductId: 93, priceMinor: 50000, createdBy: actor.email }, { actorEmail: actor.email })
    const r = await createShopSale({ contactId: null, note: null, lines: [line(chair.id)] }, 'req-ds-4', actor)
    expect(r.ok).toBe(false)
    expect(await ops.getItem(chair.id)).toMatchObject({ status: 'listed' })
  })

  it('sells a piece the website still has, takes its stock to 0', async () => {
    const { map } = await website([{ id: 94, quantity: 1, in_stock: true, published: true, updated_at: '2026-12-01T00:00:00Z' }])
    const ops = getOpsStore()
    const chair = await ops.createItem({ title: 'כורסה', status: 'listed', websiteProductId: 94, priceMinor: 50000, createdBy: actor.email }, { actorEmail: actor.email })
    const r = await createShopSale({ contactId: null, note: null, lines: [line(chair.id)] }, 'req-ds-5', actor)
    expect(r.ok, r.ok ? '' : r.message).toBe(true)
    expect(map.get(94)).toMatchObject({ quantity: 0, in_stock: false })
    expect(await ops.getItem(chair.id)).toMatchObject({ status: 'sold' })
  })

  it('hides a sold-out product from the website shop (never deletes it)', async () => {
    const { map } = await website([{ id: 95, quantity: 0, in_stock: false, published: true, updated_at: '2026-12-01T00:00:00Z' }])
    const r = await hideWebsiteProducts([95], actor)
    expect(r.refused).toEqual([])
    expect(map.get(95)).toMatchObject({ published: false })
  })
})
