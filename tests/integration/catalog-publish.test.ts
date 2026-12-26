import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeServer, resetSourceCache } from './fake-server'
import { getOpsStore } from '@/lib/ops'
import { retakeReason } from '@/lib/inventory/catalog'
import { emptyData } from '@/lib/ops/memory'

/**
 * Catalog photos + automatic publishing end to end: the in-memory store, a
 * fake website implementing product-save / product-update / product-get, and
 * Photoroom + the photo store replaced (no network, no Supabase).
 */
const pr = vi.hoisted(() => ({ calls: 0, attempts: 0, fail: false, noCredit: false, defer: false, conflict: false }))
vi.mock('@/lib/inventory/photoroom', () => ({
  photoroomConfigured: () => true,
  photoroomCatalog: async () => {
    // The real deadline arithmetic is unit-tested in tests/unit/photoroom-deadline.test.ts.
    if (pr.defer) return { ok: false, deferred: true, message: 'out of time for this run' }
    pr.attempts++
    if (pr.noCredit) return { ok: false, account: true, message: 'the Photoroom account is out of credit or has no plan: You have exhausted the number of images in your plan' }
    pr.calls++
    return pr.fail ? { ok: false, message: 'Photoroom answered 500' } : { ok: true, bytes: new ArrayBuffer(8), type: 'image/jpeg' }
  },
}))
vi.mock('@/lib/inventory/photos', async (orig) => ({
  ...(await orig<typeof import('@/lib/inventory/photos')>()),
  uploadInventoryPhoto: async () => `https://store.example/catalog-${pr.calls}.jpg`,
}))

const ck = vi.hoisted(() => ({ calls: 0, result: { ok: true, damaged: null, retake: null } as unknown }))
vi.mock('@/lib/inventory/photo-check', () => ({ checkCatalogPhoto: async () => (ck.calls++, ck.result) }))

const { publishIfReady, runWebsiteAutoPublish, setCatalogPhotoOff, setShownOnWebsite, editItem, dropPrice, checkExistingCatalogPhotos } = await import('@/lib/inventory/service')

const actor = { email: 'owner@jas.test', name: 'Owner' }
const g = globalThis as unknown as { __ccOpsData?: ReturnType<typeof emptyData> }
type P = { id: number; slug: string; published: boolean; image_url: string | null; images: string[]; quantity: number; updated_at: string }

function website() {
  const products = new Map<number, P>()
  let next = 700
  const full = (p: P) => ({ name_he: 'x', name_en: null, description_he: null, description_en: null, story_he: null, story_en: null, price: 450, original_price: null, category_id: null, condition: null, style: null, dimensions: null, material: null, origin: null, featured: false, in_stock: true, tags: [], created_at: p.updated_at, categories: null, ...p })
  const bump = (p: P) => { p.updated_at = new Date(Date.parse(p.updated_at) + 1000).toISOString() }
  return {
    products,
    handler: (r: { body: string }) => {
      const b = JSON.parse(r.body) as Record<string, unknown>
      if (b.action === 'product-meta') return { status: 200, body: { categories: [], lowStockThreshold: 2 } }
      if (b.action === 'product-save') {
        const i = b.product as Record<string, unknown>
        const p: P = { id: ++next, slug: String(i.slug), published: i.published as boolean, image_url: i.image_url as string, images: i.images as string[], quantity: i.quantity as number, updated_at: '2026-11-06T10:00:00.000Z' }
        products.set(p.id, p)
        return { status: 200, body: { product: full(p) } }
      }
      const p = products.get(b.id as number)
      if (!p) return { status: 404, body: { error: 'no product' } }
      if (b.action === 'product-get' || b.action === 'products-list') return { status: 200, body: b.action === 'product-get' ? { product: full(p) } : { products: [full(p)] } }
      if (b.action === 'product-update') {
        if (pr.conflict || p.updated_at !== b.expectUpdatedAt) return { status: 409, body: { error: 'changed' } }
        Object.assign(p, b.patch as object)
        bump(p)
        return { status: 200, body: { product: full(p) } }
      }
      return { status: 400, body: { error: `unexpected ${String(b.action)}` } }
    },
  }
}

const realFetch = globalThis.fetch
let closers: (() => Promise<void>)[] = []
beforeEach(() => {
  resetSourceCache()
  g.__ccOpsData = emptyData()
  for (const k of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'WEBSITE_URL', 'WEBSITE_COMMAND_CENTER_KEY']) delete process.env[k]
  ck.calls = 0
  ck.result = { ok: true, damaged: null, retake: null }
  pr.calls = 0
  pr.fail = false
  pr.noCredit = false
  pr.attempts = 0
  pr.defer = false
  pr.conflict = false
  // The item's photo: any https://img.example link answers with a small JPEG.
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input)
    if (/^https:\/\/(img|store)\.example\//.test(url)) return new Response(new Uint8Array([0xff, 0xd8, 0xff]), { status: 200, headers: { 'content-type': 'image/jpeg' } })
    return realFetch(input, init)
  }) as typeof fetch
})
afterEach(async () => {
  globalThis.fetch = realFetch
  await Promise.all(closers.map((c) => c()))
  closers = []
})
async function connect() {
  const w = website()
  const s = await fakeServer(w.handler)
  closers.push(s.close)
  process.env.WEBSITE_URL = s.url
  process.env.WEBSITE_COMMAND_CENTER_KEY = 'k'.repeat(40)
  return w
}
const newItem = (over: Record<string, unknown> = {}) =>
  getOpsStore().createItem({ title: 'שולחן', priceMinor: 45000, photoUrl: 'https://img.example/orig.jpg', extraPhotos: ['https://img.example/side.jpg'], websiteWanted: true, createdBy: actor.email, ...over }, { actorEmail: actor.email })

describe('marked for the website → goes up by itself, with a catalog photo', () => {
  it('waits for an approved price, then publishes with the catalog photo and the originals in the gallery', async () => {
    const w = await connect()
    const i = await newItem({ priceApproved: false })
    expect(await runWebsiteAutoPublish(actor)).toMatchObject({ listed: 0, waiting: 1 })
    expect(w.products.size).toBe(0)
    expect(pr.calls).toBe(0)

    const approved = await editItem(i.id, i.version, { priceApproved: true }, actor)
    expect(approved.ok).toBe(true)
    expect(await publishIfReady(i.id, actor)).toMatchObject({ state: 'listed' })
    const p = [...w.products.values()][0]!
    expect(p).toMatchObject({ published: true, image_url: 'https://store.example/catalog-1.jpg', images: ['https://img.example/orig.jpg#original', 'https://img.example/side.jpg'] })
    expect(await getOpsStore().getItem(i.id)).toMatchObject({ status: 'listed', photoUrl: 'https://img.example/orig.jpg', catalogPhotoFrom: 'https://img.example/orig.jpg' })
  })

  it('an edit that damaged the item is thrown away: the website keeps the original, once, and the item is marked for a new photo', async () => {
    const w = await connect()
    ck.result = { ok: true, damaged: 'חלק מהברז נמחק', retake: null }
    const i = await newItem()
    const r = await runWebsiteAutoPublish(actor)
    expect(r).toMatchObject({ listed: 1, photos: 0 })
    expect([...w.products.values()][0]!.image_url).toBe('https://img.example/orig.jpg')
    const cur = (await getOpsStore().getItem(i.id))!
    expect(cur.catalogPhotoUrl).toBeNull()
    expect(retakeReason(cur)).toMatch(/חלק מהברז נמחק/)
    // Not paid for again for the same photo; a new main photo clears the mark.
    await runWebsiteAutoPublish(actor)
    expect(pr.calls).toBe(1)
    expect(retakeReason({ ...cur, photoUrl: 'https://img.example/new.jpg' })).toBeNull()
  })

  it('a faithful edit of a poor photo is used and marked; a check that could not run is used and reported', async () => {
    const w = await connect()
    ck.result = { ok: true, damaged: null, retake: 'השולחן חתוך' }
    const i = await newItem()
    await runWebsiteAutoPublish(actor)
    expect([...w.products.values()][0]!.image_url).toBe('https://store.example/catalog-1.jpg')
    expect(retakeReason((await getOpsStore().getItem(i.id))!)).toMatch(/השולחן חתוך/)
    ck.result = { ok: false, message: 'timeout' }
    await newItem({ photoUrl: 'https://img.example/b.jpg' })
    const r = await runWebsiteAutoPublish(actor)
    expect(r.photos).toBe(1)
    expect(r.problems.join(' ')).toMatch(/not compared with the original \(timeout\)/)
  })

  it('checking photos made before the check: reading changes nothing; applying drops a damaged edit and marks a poor photo', async () => {
    const w = await connect()
    const i = await newItem()
    await runWebsiteAutoPublish(actor)
    const p = [...w.products.values()][0]!
    ck.result = { ok: true, damaged: null, retake: 'ספרים על השולחן' }
    await checkExistingCatalogPhotos([i.sku])
    expect(retakeReason((await getOpsStore().getItem(i.id))!)).toBeNull()
    expect((await checkExistingCatalogPhotos([i.sku], actor))[0]).toMatchObject({ applied: 'marked for a retake' })
    expect(p).toMatchObject({ image_url: 'https://store.example/catalog-1.jpg', images: expect.arrayContaining(['https://img.example/orig.jpg#original=retake']) })
    ck.result = { ok: true, damaged: 'הרגל נמחקה', retake: null }
    expect((await checkExistingCatalogPhotos([i.sku], actor))[0]).toMatchObject({ applied: 'back to the original photo' })
    expect(p.image_url).toBe('https://img.example/orig.jpg')
    expect(retakeReason((await getOpsStore().getItem(i.id))!)).toMatch(/הרגל נמחקה/)
    // The dropped edit is not paid for again.
    await runWebsiteAutoPublish(actor)
    expect(pr.calls).toBe(1)
  })

  it('an item nobody marked is never published by the automatic step', async () => {
    const w = await connect()
    await newItem({ websiteWanted: false })
    expect(await runWebsiteAutoPublish(actor)).toMatchObject({ listed: 0, waiting: 0 })
    expect(w.products.size).toBe(0)
  })

  it('a workshop item waits; "don\'t put it on the website" stops it for good', async () => {
    const w = await connect()
    const ws = await getOpsStore().saveLocation({ name: 'בית מלאכה', kind: 'zone' })
    const i = await newItem({ locationId: ws.id })
    expect(await runWebsiteAutoPublish(actor)).toMatchObject({ waiting: 1 })
    expect(await setShownOnWebsite(i.id, false, actor)).toMatchObject({ ok: true })
    const cur = (await getOpsStore().getItem(i.id))!
    expect(cur.websiteWanted).toBe(false)
    await getOpsStore().applyItem(i.id, {}, { locationId: null }, { type: 'move', actorEmail: 'x' })
    expect(await runWebsiteAutoPublish(actor)).toMatchObject({ listed: 0, waiting: 0 })
    expect(w.products.size).toBe(0)
  })

  it('the hourly run counts catalog photos made while publishing, and reports a Photoroom failure', async () => {
    await connect()
    await newItem()
    expect(await runWebsiteAutoPublish(actor)).toMatchObject({ listed: 1, photos: 1, problems: [] })
    pr.fail = true
    await newItem({ photoUrl: 'https://img.example/other.jpg' })
    const r = await runWebsiteAutoPublish(actor)
    expect(r).toMatchObject({ listed: 1, photos: 0 })
    expect(r.problems.join(' ')).toMatch(/No catalog photo: Photoroom answered 500/)
  })

  it('out of Photoroom credit: items still go up, ONE call per run, and every photo is made once credit is back', async () => {
    const w = await connect()
    pr.noCredit = true
    await newItem()
    await newItem({ photoUrl: 'https://img.example/two.jpg' })
    const first = await runWebsiteAutoPublish(actor)
    expect(first).toMatchObject({ listed: 2, photos: 0 })
    expect(pr.attempts).toBe(1)
    expect(first.problems).toHaveLength(1)
    expect(first.problems[0]).toMatch(/Photoroom: .*out of credit/)
    expect([...w.products.values()].map((p) => p.image_url).sort()).toEqual(['https://img.example/orig.jpg', 'https://img.example/two.jpg'])

    // Still no credit: one refused call an hour; once each item carries the reason, nothing is written again.
    const store = getOpsStore()
    await runWebsiteAutoPublish(actor)
    await runWebsiteAutoPublish(actor)
    expect(pr.attempts).toBe(3)
    const before = (await store.listItems({ limit: 10 })).map((i) => i.version).sort().join()
    await runWebsiteAutoPublish(actor)
    await runWebsiteAutoPublish(actor)
    expect(pr.attempts).toBe(5)
    expect((await store.listItems({ limit: 10 })).map((i) => i.version).sort().join()).toBe(before)

    // Credit bought: the next run makes both and swaps them in on the website.
    pr.noCredit = false
    expect(await runWebsiteAutoPublish(actor)).toMatchObject({ photos: 2, problems: [] })
    expect([...w.products.values()].every((p) => String(p.image_url).startsWith('https://store.example/catalog-'))).toBe(true)
  })

  it('Photoroom failing never blocks the sale: listed with the original, and not retried every hour', async () => {
    const w = await connect()
    pr.fail = true
    const i = await newItem()
    const r = await publishIfReady(i.id, actor)
    expect(r).toMatchObject({ state: 'listed' })
    expect(r.state === 'listed' && r.warning).toMatch(/No catalog photo/)
    expect([...w.products.values()][0]).toMatchObject({ image_url: 'https://img.example/orig.jpg', images: ['https://img.example/side.jpg'] })
    expect(await getOpsStore().getItem(i.id)).toMatchObject({ catalogPhotoError: 'Photoroom answered 500', catalogPhotoUrl: null })
    await runWebsiteAutoPublish(actor)
    await runWebsiteAutoPublish(actor)
    expect(pr.calls).toBe(1)
  })

  it('"use the original photo" swaps the website back; the catalog photo is kept to switch again', async () => {
    const w = await connect()
    const i = await newItem()
    await publishIfReady(i.id, actor)
    expect(await setCatalogPhotoOff(i.id, true, actor)).toMatchObject({ ok: true })
    const p = [...w.products.values()][0]!
    expect(p).toMatchObject({ image_url: 'https://img.example/orig.jpg', images: ['https://img.example/side.jpg'] })
    expect(await getOpsStore().getItem(i.id)).toMatchObject({ catalogPhotoOff: true, catalogPhotoUrl: 'https://store.example/catalog-1.jpg' })
    await setCatalogPhotoOff(i.id, false, actor)
    expect(p.image_url).toBe('https://store.example/catalog-1.jpg')
    expect(pr.calls).toBe(1)
  })

  it('a new main photo on a listed item gets a new catalog photo on the next hourly run', async () => {
    const w = await connect()
    const i = await newItem()
    await publishIfReady(i.id, actor)
    const cur = (await getOpsStore().getItem(i.id))!
    await editItem(i.id, cur.version, { photoUrl: 'https://img.example/better.jpg' }, actor)
    expect(await runWebsiteAutoPublish(actor)).toMatchObject({ photos: 1 })
    expect([...w.products.values()][0]).toMatchObject({ image_url: 'https://store.example/catalog-2.jpg', images: ['https://img.example/better.jpg#original', 'https://img.example/side.jpg'] })
  })

  it('only new products are edited by themselves: older stock keeps its original, listed or going up now; an edited one is edited again after a retake', async () => {
    const w = await connect()
    const old = (id: string) => { const it = g.__ccOpsData!.items.find((x) => x.id === id)!; it.createdAt = '2026-12-20T10:00:00.000Z' }
    const stored = await newItem()
    old(stored.id)
    expect(await runWebsiteAutoPublish(actor)).toMatchObject({ listed: 1, photos: 0, problems: [] })
    expect([...w.products.values()][0]!.image_url).toBe('https://img.example/orig.jpg')
    // Listed now, still not edited; nor after a new main photo.
    const listed = (await getOpsStore().getItem(stored.id))!
    await editItem(stored.id, listed.version, { photoUrl: 'https://img.example/better.jpg' }, actor)
    expect(await runWebsiteAutoPublish(actor)).toMatchObject({ photos: 0, problems: [] })
    expect(pr.calls).toBe(0)
    // A new product is edited; once edited, a new main photo is edited too, however old the item is by then.
    const fresh = await newItem({ title: 'כיסא' })
    expect(await runWebsiteAutoPublish(actor)).toMatchObject({ listed: 1, photos: 1 })
    old(fresh.id)
    expect(await runWebsiteAutoPublish(actor)).toMatchObject({ photos: 0 })
    const cur = (await getOpsStore().getItem(fresh.id))!
    await editItem(fresh.id, cur.version, { photoUrl: 'https://img.example/b.jpg' }, actor)
    expect(await runWebsiteAutoPublish(actor)).toMatchObject({ photos: 1 })
    expect(pr.calls).toBe(2)
  })

  it('a run out of time starts nothing more: the item waits for the next run, nothing is recorded against it', async () => {
    const w = await connect()
    const i = await newItem()
    expect(await runWebsiteAutoPublish(actor, { deadline: Date.now() + 5_000 })).toMatchObject({ listed: 0, deferred: 1, problems: [] })
    expect(w.products.size).toBe(0)
    expect(pr.calls).toBe(0)
    expect(await getOpsStore().getItem(i.id)).toMatchObject({ status: 'in_storage', catalogPhotoError: null })
    expect(await runWebsiteAutoPublish(actor, { deadline: Date.now() + 60_000 })).toMatchObject({ listed: 1, photos: 1, deferred: 0 })
  })

  it('a Photoroom edit cut short by the deadline is not a failure of the photo: the next run makes it', async () => {
    const w = await connect()
    const i = await newItem()
    await publishIfReady(i.id, actor)
    const cur = (await getOpsStore().getItem(i.id))!
    await editItem(i.id, cur.version, { photoUrl: 'https://img.example/better.jpg' }, actor)
    pr.defer = true
    const r = await runWebsiteAutoPublish(actor, { deadline: Date.now() + 60_000 })
    expect(r).toMatchObject({ photos: 0, deferred: 1, problems: [] })
    expect(await getOpsStore().getItem(i.id)).toMatchObject({ catalogPhotoError: null, catalogPhotoFrom: 'https://img.example/orig.jpg' })
    pr.defer = false
    expect(await runWebsiteAutoPublish(actor)).toMatchObject({ photos: 1 })
    expect([...w.products.values()][0]).toMatchObject({ image_url: 'https://store.example/catalog-2.jpg' })
  })
})

describe('"not selling" price drop: one price in the shop and on the website', () => {
  async function listed() {
    const w = await connect()
    const i = await newItem()
    expect(await publishIfReady(i.id, actor)).toMatchObject({ state: 'listed' })
    const p = [...w.products.values()][0]! as P & { price?: number }
    return { p, item: (await getOpsStore().getItem(i.id))! }
  }

  it('lowers the price on the website and on the item, approved, with the old and new price in the history', async () => {
    const { p, item } = await listed()
    expect(await dropPrice(item.id, item.version, 45000, 40000, actor)).toMatchObject({ ok: true })
    expect(p.price).toBe(400)
    expect(await getOpsStore().getItem(item.id)).toMatchObject({ priceMinor: 40000, priceApproved: true })
    const last = (await getOpsStore().movements(item.id)).find((m) => (m.detail as { priceDrop?: boolean } | null)?.priceDrop)
    expect(last?.detail).toMatchObject({ changes: { priceMinor: { from: 45000, to: 40000 } } })
  })

  it('a list loaded before the price changed is refused, so two taps never drop it twice', async () => {
    const { p, item } = await listed()
    expect(await dropPrice(item.id, item.version, 45000, 40000, actor)).toMatchObject({ ok: true })
    expect(await dropPrice(item.id, item.version, 45000, 35000, actor)).toMatchObject({ ok: false })
    expect(p.price).toBe(400)
    expect(await getOpsStore().getItem(item.id)).toMatchObject({ priceMinor: 40000 })
  })

  it('only a drop: an equal or higher price is refused before anything is written', async () => {
    const { p, item } = await listed()
    expect(await dropPrice(item.id, item.version, 45000, 45000, actor)).toMatchObject({ ok: false })
    expect(await dropPrice(item.id, item.version, 45000, 50000, actor)).toMatchObject({ ok: false })
    expect(p.price).toBeUndefined()
  })

  it('the website refusing (409) leaves both prices as they were', async () => {
    const { p, item } = await listed()
    pr.conflict = true
    const r = await dropPrice(item.id, item.version, 45000, 40000, actor)
    expect(r.ok).toBe(false)
    expect(p.price).toBeUndefined()
    expect(await getOpsStore().getItem(item.id)).toMatchObject({ priceMinor: 45000 })
  })

  it('an item with no website product drops in the command center only', async () => {
    await connect()
    const i = await newItem({ websiteWanted: false })
    expect(await dropPrice(i.id, i.version, 45000, 40000, actor)).toMatchObject({ ok: true })
    expect(await getOpsStore().getItem(i.id)).toMatchObject({ priceMinor: 40000 })
  })

  it('editing the price on the item card changes the website price too; a refusal says so', async () => {
    const { p, item } = await listed()
    expect(await editItem(item.id, item.version, { priceMinor: 39000 }, actor)).toMatchObject({ ok: true, message: expect.stringMatching(/website shows the new price/) })
    expect(p.price).toBe(390)
    pr.conflict = true
    const cur = (await getOpsStore().getItem(item.id))!
    const r = await editItem(item.id, cur.version, { priceMinor: 38000 }, actor)
    expect(r).toMatchObject({ ok: true, warning: expect.stringMatching(/still shows the old price/) })
    expect(p.price).toBe(390)
  })
})
