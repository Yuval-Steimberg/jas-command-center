import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fakeServer, resetSourceCache } from './fake-server'
import { getOpsStore } from '@/lib/ops'
import { emptyData } from '@/lib/ops/memory'
import { getSalesStore } from '@/lib/sales/store'
import { recordOutsideSale, undoOutsideSale } from '@/lib/sales/service'
import { saleMoney } from '@/lib/sales/model'
import { outsideSaleInput, outsideUndoRefund } from '@/lib/sales/outside'

/**
 * "Sold outside the system" (yuval 2026-12-26): one shop sale, handed over at
 * once, website stock taken by the same compare-and-set as a counter sale,
 * never a terminal push; and a wrong tap is undone to nothing.
 */
const actor = { email: 'seller@jas.test', name: 'Seller' }
const g = globalThis as unknown as { __ccOpsData?: ReturnType<typeof emptyData> }
type Product = { id: number; quantity: number; in_stock: boolean; published: boolean; updated_at: string }

let closers: (() => Promise<void>)[] = []
beforeEach(() => {
  resetSourceCache()
  g.__ccOpsData = emptyData()
  for (const k of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'WEBSITE_URL', 'WEBSITE_COMMAND_CENTER_KEY', 'GROW_USER_ID']) delete process.env[k]
})
afterEach(async () => {
  await Promise.all(closers.map((c) => c()))
  closers = []
})

async function website(products: Product[]) {
  const map = new Map(products.map((p) => [p.id, p]))
  const full = (p: Product) => ({ ...p, slug: `p-${p.id}`, name_he: 'x', price: 500, name_en: null, original_price: null, featured: false, image_url: null, categories: null })
  const s = await fakeServer((r: { body: string }) => {
    const b = JSON.parse(r.body) as Record<string, unknown>
    if (b.action === 'products-list') return { status: 200, body: { products: [...map.values()].filter((p) => !b.ids || (b.ids as number[]).includes(p.id)).map((p) => full(p)) } }
    if (b.action === 'stock-set') {
      const p = map.get(b.id as number)!
      if (p.quantity !== b.expectQuantity) return { status: 409, body: { error: 'The stock changed since it was loaded (a sale or another edit). Reload and try again.' } }
      p.quantity = b.quantity as number
      p.in_stock = p.quantity > 0
      p.updated_at = new Date().toISOString()
      return { status: 200, body: { product: { id: p.id, quantity: p.quantity, in_stock: p.in_stock, updated_at: p.updated_at } } }
    }
    if (b.action === 'product-update') {
      const p = map.get(b.id as number)!
      Object.assign(p, (b.patch as Partial<Product>) ?? {})
      return { status: 200, body: { product: full(p) } }
    }
    // An older website (no stock-take) answers an unknown action with 400, as the real one does.
    if (b.action === 'stock-take') return { status: 400, body: { error: 'Unknown action' } }
    return { status: 200, body: {} }
  })
  closers.push(s.close)
  process.env.WEBSITE_URL = s.url
  process.env.WEBSITE_COMMAND_CENTER_KEY = 'k'.repeat(40)
  return { map }
}

describe('outsideSaleInput (pure)', () => {
  const item = { id: '00000000-0000-4000-8000-000000000001', version: 3, quantity: 4, status: 'in_storage' }
  it('records a paid way as a payment of the total, and "unknown" as other', () => {
    const r = outsideSaleInput(item, { units: 2, unitPriceMinor: 10000, payment: 'unknown', note: null })
    expect(r.ok && r.input.payment).toEqual({ amountMinor: 20000, method: 'other', note: 'נמכר מחוץ למערכת' })
    expect(r.ok && r.input.lines[0]).toMatchObject({ quantity: 2, fulfilment: 'pickup', version: 3 })
  })
  it('records no payment when unpaid or for nothing', () => {
    expect(outsideSaleInput(item, { units: 1, unitPriceMinor: 10000, payment: 'unpaid', note: null })).toMatchObject({ ok: true, input: { payment: null } })
    expect(outsideSaleInput(item, { units: 1, unitPriceMinor: 0, payment: 'cash', note: null })).toMatchObject({ ok: true, input: { payment: null } })
  })
  it('refuses more units than in stock and an item no longer in stock', () => {
    expect(outsideSaleInput(item, { units: 5, unitPriceMinor: 1, payment: 'cash', note: null }).ok).toBe(false)
    expect(outsideSaleInput({ ...item, status: 'sold' }, { units: 1, unitPriceMinor: 1, payment: 'cash', note: null }).ok).toBe(false)
  })
  it('undo gives back the net paid, in the way it came', () => {
    expect(outsideUndoRefund([{ amountMinor: 5000, method: 'bit' }])).toEqual({ amountMinor: 5000, method: 'bit' })
    expect(outsideUndoRefund([])).toBeNull()
  })
})

describe('mark sold outside the system', () => {
  it('sells a listed piece: website stock to 0, item delivered, sale paid and closed, nothing open to hand over', async () => {
    const { map } = await website([{ id: 70, quantity: 1, in_stock: true, published: true, updated_at: '2026-12-01T00:00:00Z' }])
    const ops = getOpsStore()
    const chair = await ops.createItem({ title: 'כורסה', status: 'listed', websiteProductId: 70, priceMinor: 50000, createdBy: actor.email }, { actorEmail: actor.email })
    const r = await recordOutsideSale(chair.id, chair.version, { units: 1, unitPriceMinor: 45000, payment: 'bit', note: 'יריד' }, 'req-out-1', actor)
    expect(r.ok, r.ok ? '' : r.message).toBe(true)
    expect(map.get(70)).toMatchObject({ quantity: 0 })
    expect(await ops.getItem(chair.id)).toMatchObject({ status: 'delivered' })
    const d = (await getSalesStore().getSale(r.ok ? r.sale.id : ''))!
    expect(d.sale.note).toMatch(/^נמכר מחוץ למערכת · שולם בביט · יריד/)
    expect(d.lines.every((l) => l.status === 'done')).toBe(true)
    expect(saleMoney(d.sale, d.lines, d.payments)).toMatchObject({ dueMinor: 45000, paidMinor: 45000, state: 'paid' })
  })

  it('sells part of a lot and keeps the rest in stock', async () => {
    const ops = getOpsStore()
    const lot = await ops.createItem({ title: 'כיסאות', kind: 'batch', quantity: 5, status: 'in_storage', priceMinor: 9000, createdBy: actor.email }, { actorEmail: actor.email })
    const r = await recordOutsideSale(lot.id, lot.version, { units: 2, unitPriceMinor: 9000, payment: 'unknown', note: null }, 'req-out-2', actor)
    expect(r.ok, r.ok ? '' : r.message).toBe(true)
    expect(await ops.getItem(lot.id)).toMatchObject({ status: 'in_storage', quantity: 3 })
  })

  it('undo brings it back and nets the money to zero; a second undo changes nothing', async () => {
    const ops = getOpsStore()
    const lamp = await ops.createItem({ title: 'מנורה', status: 'in_storage', priceMinor: 20000, createdBy: actor.email }, { actorEmail: actor.email })
    const r = await recordOutsideSale(lamp.id, lamp.version, { units: 1, unitPriceMinor: 20000, payment: 'cash', note: null }, 'req-out-3', actor)
    expect(r.ok).toBe(true)
    const saleId = r.ok ? r.sale.id : ''
    const u = await undoOutsideSale(saleId, 'req-undo-3', actor)
    expect(u.ok, u.message).toBe(true)
    expect(await ops.getItem(lamp.id)).toMatchObject({ status: 'in_storage', quantity: 1 })
    const d = (await getSalesStore().getSale(saleId))!
    expect(saleMoney(d.sale, d.lines, d.payments)).toMatchObject({ dueMinor: 0, paidMinor: 0 })
    expect((await undoOutsideSale(saleId, 'req-undo-3b', actor)).ok).toBe(false)
  })

  it('refuses a stale page and never undoes an ordinary counter sale', async () => {
    const ops = getOpsStore()
    const t = await ops.createItem({ title: 'שולחן', status: 'in_storage', priceMinor: 30000, createdBy: actor.email }, { actorEmail: actor.email })
    expect((await recordOutsideSale(t.id, t.version + 1, { units: 1, unitPriceMinor: 1, payment: 'cash', note: null }, 'req-out-4', actor)).ok).toBe(false)
    const sale = await getSalesStore().createSale({ contactId: null, note: null, lines: [{ itemId: t.id, quantity: 1, unitPriceMinor: 30000, fulfilment: 'pickup' }] }, 'req-counter', actor.email)
    expect((await undoOutsideSale(sale.sale.id, 'req-undo-4', actor)).ok).toBe(false)
  })
})
