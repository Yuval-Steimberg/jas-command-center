import 'server-only'
import { ConflictError, getOpsStore } from '@/lib/ops'
import type { Item } from '@/lib/ops/types'
import { touchContact } from '@/lib/crm/service'
import { hideSoldOutSoon, markDelivered, shiftWebsiteStock, takeWebsiteStock, undoWebsiteShift, type Actor } from '@/lib/inventory/service'
import type { Stopwatch } from '@/lib/stopwatch'
import { formatAgorot } from '@/lib/money'
import { syncWebsiteOrdersSoon } from '@/lib/sync/soon'
import { websiteRefusalHe } from './website-refusal'
import { getSalesStore, type SaleDetail } from './store'
import { basketProblem, keptQty, unitsValue, type Fulfilment, type PaymentMethod, type Sale, type SaleInput, type SaleLine } from './model'
import { isOutsideSale, outsideSaleInput, outsideUndoRefund, type OutsideForm } from './outside'
import { FREE_NOTE, freeItemFields, freeLineProblem, freeSaleLine, type FreeLineInput } from './free-lines'

/**
 * Shop sales across systems. The order of steps follows the inventory rule
 * (lib/inventory/service.ts): take listed units off the WEBSITE first
 * (compare-and-set), then write the sale here in one transaction, and if that
 * is refused put the website stock back. So a basket either sells completely
 * in exactly one place, or not at all.
 */
/** `replay`: this request id had already created the sale (a repeated tap); nothing new was written. */
export type SaleResult = { ok: true; sale: Sale; message: string; warning?: string; replay?: boolean } | { ok: false; message: string }
export type LineResult = { ok: boolean; message: string; warning?: string }

const why = (e: unknown) => (e instanceof ConflictError ? `${e.message}.` : e instanceof Error ? e.message : String(e))

/**
 * `freeLines`: things without a code, typed at the counter (lib/sales/free-lines.ts). Each becomes an item
 * just before the sale; if the sale is then refused, or a repeated tap finds it already recorded, those
 * items are retired at once (disposed, with a note), so nothing typed is left standing in stock.
 */
export async function createShopSale(input: SaleInput & { freeLines?: FreeLineInput[] }, requestId: string, actor: Actor, sw?: Stopwatch): Promise<SaleResult> {
  const free = input.freeLines ?? []
  for (const f of free) {
    const p = freeLineProblem(f)
    if (p) return { ok: false, message: p }
  }
  // The basket rules (one line at least, discount ≤ value, …) over every line, typed ones included.
  const problem = basketProblem({ ...input, lines: [...input.lines, ...free.map((f, k) => freeSaleLine(f, { id: `free:${k}`, version: 1 }))] })
  if (problem) return { ok: false, message: problem }
  const sales = getSalesStore()
  const ops = getOpsStore()
  // A repeated tap is answered BEFORE the website is touched (it used to take the website's stock a second time).
  const [items, prior] = await Promise.all([input.lines.length ? ops.listItems({ ids: input.lines.map((l) => l.itemId), limit: input.lines.length }) : Promise.resolve([]), sales.saleByRequest(requestId)])
  sw?.lap('read')
  if (prior) return { ok: true, sale: prior, replay: true, message: `Already recorded as ${prior.number}.` }
  const byId = new Map(items.map((i) => [i.id, i]))
  for (const l of input.lines) if (!byId.has(l.itemId)) return { ok: false, message: 'An item in the basket no longer exists. Reload.' }

  // 1. Website first: a listed item (or units of a listed lot) leaves the website's stock.
  //    One read + one compare-and-set per product, every product at once.
  const listed = input.lines
    .map((l) => ({ l, it: byId.get(l.itemId)! }))
    .filter(({ it }) => it.status === 'listed' && it.websiteProductId != null)
  const shifted: { productId: number; had: number; now: number }[] = []
  const undo = async () => (await Promise.all(shifted.map((s) => undoWebsiteShift(s.productId, s)))).filter(Boolean).join(' ')
  const take = async ({ l, it }: (typeof listed)[number]) => {
    const whole = it.kind === 'unique' || l.quantity >= it.quantity
    const r = await takeWebsiteStock(it.websiteProductId!, whole ? 'all' : l.quantity, { need: l.quantity })
    if (r.ok) shifted.push({ productId: it.websiteProductId!, had: r.had, now: r.now })
    return { it, r }
  }
  // Two lines on one website product must see each other's change: those go one after the other.
  const oneEach = new Set(listed.map((x) => x.it.websiteProductId)).size === listed.length
  const taken = oneEach ? await Promise.all(listed.map(take)) : await listed.reduce<Promise<Awaited<ReturnType<typeof take>>[]>>(async (acc, x) => {
    const done = await acc
    return done.some((d) => !d.r.ok) ? done : [...done, await take(x)]
  }, Promise.resolve([]))
  const refused = taken.find((t) => !t.r.ok)
  if (refused) {
    const w = await undo()
    const r = refused.r as { message: string; soldOnline?: boolean }
    // Sold online: bring the website's order in now instead of at the next hourly run, so the item shows as sold here.
    if (r.soldOnline) syncWebsiteOrdersSoon()
    return { ok: false, message: `לא נמכר: ${refused.it.sku}: ${websiteRefusalHe(r.message)}.${w ? ` ${w}` : ''}` }
  }
  if (listed.length) sw?.lap('website')

  // 2. Typed lines become items, then the sale takes every line or none.
  const made: Item[] = []
  const retire = async () => {
    for (const it of made) {
      try {
        await ops.applyItem(it.id, { version: it.version, from: ['in_storage'] }, { status: 'disposed', dispositionNote: `${FREE_NOTE}: המכירה לא נשמרה` }, { type: 'dispose', actorEmail: actor.email, note: 'המכירה לא נשמרה' })
      } catch {
        // Left in storage; it has no label, so the stock count shows it.
      }
    }
  }
  try {
    for (const f of free) made.push(await ops.createItem(freeItemFields(f, actor.email), { actorEmail: actor.email, refKind: 'sale_request', refId: requestId, note: FREE_NOTE }))
  } catch (e) {
    await retire()
    const w = await undo()
    return { ok: false, message: `Not sold: ${why(e)}${w ? ` ${w}` : ''}` }
  }
  for (const it of made) byId.set(it.id, it)
  const lines = [...input.lines, ...free.map((f, k) => freeSaleLine(f, made[k]!))]
  if (free.length) sw?.lap('free_items')
  let res: { sale: Sale; replay: boolean }
  try {
    res = await sales.createSale({ ...input, lines }, requestId, actor.email, { checked: true })
  } catch (e) {
    await retire()
    const w = await undo()
    return { ok: false, message: `Not sold: ${why(e)}${w ? ` ${w}` : ''}` }
  }
  sw?.lap('sale')
  if (res.replay) {
    await retire()
    return { ok: true, sale: res.sale, replay: true, message: `Already recorded as ${res.sale.number}.` }
  }

  // 3. The customer's timeline. A failure here is reported, the sale stands.
  let warning: string | undefined
  if (input.contactId) {
    try {
      const what = lines.map((l) => `${byId.get(l.itemId)!.sku}${l.quantity > 1 ? ` ×${l.quantity}` : ''}`).join(', ')
      await touchContact(input.contactId, { channel: 'in_person', direction: 'none', summary: `Bought ${what} in the shop (${res.sale.number}, ${formatAgorot(res.sale.totalMinor)})`, refKind: 'sale', refId: res.sale.id }, actor.email, 'customer')
    } catch (e) {
      warning = `Sold, but the customer's timeline was not updated (${why(e)})`
    }
    sw?.lap('timeline')
  }
  // 4. A product this sale sold out leaves the website shop (unpublished, never deleted: orders point at it).
  //    Its stock is already 0, which is what stops a second sale; hiding is presentation, so it runs after the
  //    answer and a failure only leaves a "sold out" card. A return relists and publishes it again.
  const soldOut = shifted.filter((s) => s.now === 0).map((s) => s.productId)
  if (soldOut.length) hideSoldOutSoon(soldOut, actor)
  // 5. A typed pickup line leaves with the customer now: hand it over, so it never waits in the pickup queue.
  const freeIds = new Set(made.map((m) => m.id))
  if (free.some((f) => f.fulfilment === 'pickup')) {
    const detail = await sales.getSale(res.sale.id)
    const now = (detail?.lines ?? []).filter((l) => freeIds.has(l.itemId) && l.fulfilment === 'pickup' && l.status === 'open')
    const failed = (await Promise.all(now.map((l) => handOverLine(l.id, actor)))).filter((h) => !h.ok)
    if (failed.length) warning = [warning, `Sold, but ${failed.length} item(s) without a code were not marked handed over: ${failed.map((h) => h.message).join(' ')}`].filter(Boolean).join(' ')
  }
  const deliveries = lines.filter((l) => l.fulfilment === 'delivery').length
  return { ok: true, sale: res.sale, message: `Sold: ${res.sale.number}, ${formatAgorot(res.sale.totalMinor)}${res.sale.discountMinor ? ` after a ${formatAgorot(res.sale.discountMinor)} discount` : ''}.${deliveries ? ` ${deliveries} ${deliveries === 1 ? 'delivery' : 'deliveries'} planned.` : ''}`, warning }
}

/**
 * A line was handed over (collected, or delivered). The line closes
 * conditionally; the item becomes `delivered` once it is sold out and no other
 * line still owes it to a customer.
 */
export async function handOverLine(lineId: string, actor: Actor, ref?: { kind: string; id: string }): Promise<LineResult> {
  const sales = getSalesStore()
  const line = await sales.closeLine(lineId)
  if (!line) {
    const cur = await sales.getLine(lineId)
    return { ok: false, message: !cur ? 'Sale line not found.' : `This line is already ${cur.status === 'done' ? 'handed over' : cur.status}.` }
  }
  const warning = await settleItem(line.itemId, actor, ref ?? { kind: 'sale_line', id: line.id })
  return { ok: true, message: line.fulfilment === 'pickup' ? 'Marked as collected.' : 'Marked as delivered.', warning }
}

async function settleItem(itemId: string, actor: Actor, ref: { kind: string; id: string }): Promise<string | undefined> {
  const item = await getOpsStore().getItem(itemId)
  if (!item || item.status !== 'sold') return undefined
  const open = (await getSalesStore().linesForItems([itemId])).filter((l) => l.status === 'open')
  if (open.length) return undefined
  const r = await markDelivered(itemId, null, actor, ref)
  return r.ok ? undefined : `The item was not marked delivered: ${r.message}`
}

/**
 * Change how a line is handed over: pickup ↔ delivery, or a delivery's
 * address / day. A planned delivery is moved or cancelled with it; one already
 * out on the road is not.
 */
export async function setLineFulfilment(lineId: string, to: Fulfilment, where: { address: string | null; scheduledFor: string | null; timeWindow: string | null }, actor: Actor): Promise<LineResult> {
  const sales = getSalesStore()
  const ops = getOpsStore()
  const line = await sales.getLine(lineId)
  if (!line) return { ok: false, message: 'Sale line not found.' }
  if (line.status !== 'open') return { ok: false, message: 'This line was already handed over or returned.' }
  if (to === 'delivery' && !where.address?.trim()) return { ok: false, message: 'A delivery needs an address.' }
  const deliveries = (await ops.listDeliveries({ saleLineIds: [lineId] })).filter((d) => d.status === 'planned' || d.status === 'out' || d.status === 'failed')
  if (deliveries.some((d) => d.status === 'out')) return { ok: false, message: 'The delivery is already out. Close it on Deliveries first.' }
  const detail = await sales.getSale(line.saleId)
  const patch = to === 'pickup' ? { fulfilment: to, address: null, scheduledFor: null, timeWindow: null } : { fulfilment: to, address: where.address!.trim(), scheduledFor: where.scheduledFor, timeWindow: where.timeWindow }
  const updated = await sales.updateLine(lineId, patch)
  if (!updated) return { ok: false, message: 'Someone changed this line meanwhile. Reload.' }
  if (to === 'pickup') {
    for (const d of deliveries) await ops.updateDelivery(d.id, d.status, { status: 'cancelled', note: `${d.note ? `${d.note} · ` : ''}switched to pickup` })
    return { ok: true, message: 'Switched to pickup.' }
  }
  const current = deliveries.find((d) => d.status === 'planned' || d.status === 'failed')
  if (current) {
    const moved = await ops.updateDelivery(current.id, current.status, { status: 'planned', address: patch.address, scheduledFor: patch.scheduledFor, timeWindow: patch.timeWindow })
    if (!moved) return { ok: true, message: 'Saved on the sale.', warning: 'The delivery changed meanwhile; check it on Deliveries.' }
    return { ok: true, message: line.fulfilment === 'delivery' ? 'Delivery rescheduled.' : 'Switched to delivery.' }
  }
  await ops.createDelivery({ itemId: line.itemId, contactId: detail?.sale.contactId ?? null, address: patch.address, scheduledFor: patch.scheduledFor, timeWindow: patch.timeWindow, note: detail?.sale.number ?? null, createdBy: actor.email, saleLineId: line.id })
  return { ok: true, message: 'Delivery planned.' }
}

/**
 * Some or all units of a line come back. The line and the item change in one
 * transaction; a listed lot that kept units on sale gets them back on the
 * website too. Money goes back through the till or Grow and is recorded as a
 * negative payment, never here.
 */
export async function returnSaleUnits(lineId: string, units: number, expectReturned: number | null, locationId: string | null, reason: string, actor: Actor): Promise<LineResult> {
  const sales = getSalesStore()
  const line = await sales.getLine(lineId)
  if (!line) return { ok: false, message: 'Sale line not found.' }
  if (units > keptQty(line)) return { ok: false, message: `Only ${keptQty(line)} still with the customer.` }
  let updated: SaleLine
  try {
    updated = await sales.returnUnits(lineId, units, expectReturned, locationId, reason, actor.email)
  } catch (e) {
    return { ok: false, message: `Not returned: ${why(e)}` }
  }
  const item = await getOpsStore().getItem(line.itemId)
  let warning: string | undefined
  if (item?.status === 'listed' && item.websiteProductId != null) {
    const s = await shiftWebsiteStock(item.websiteProductId, units)
    if (!s.ok) warning = `Back in stock here, but the website stock was not raised by ${units} (${s.message}). Set it on the website product page.`
  }
  const refund = unitsValue(line, line.returnedQty + units) - unitsValue(line, line.returnedQty)
  return { ok: true, message: `${units} back in stock. If the customer paid, refund ${formatAgorot(refund)} and record it as a refund on this sale.${updated.status === 'returned' ? '' : ` ${keptQty(updated)} still with the customer.`}`, warning }
}

export async function recordPayment(saleId: string, p: { amountMinor: number; method: PaymentMethod; note: string | null }, requestId: string, actor: Actor): Promise<LineResult> {
  try {
    const r = await getSalesStore().addPayment(saleId, p, requestId, actor.email)
    if (r.replay) return { ok: true, message: 'Already recorded.' }
    return { ok: true, message: p.amountMinor < 0 ? `Refund of ${formatAgorot(-p.amountMinor)} recorded.` : `Payment of ${formatAgorot(p.amountMinor)} recorded.` }
  } catch (e) {
    return { ok: false, message: `Not recorded: ${why(e)}` }
  }
}

/** The sale lines that still tie an item to a customer (for the item page). */
export async function openSaleOf(item: Pick<Item, 'id'>): Promise<{ line: SaleLine; detail: SaleDetail } | null> {
  const lines = (await getSalesStore().linesForItems([item.id])).filter((l) => keptQty(l) > 0)
  const line = lines.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  if (!line) return null
  const detail = await getSalesStore().getSale(line.saleId)
  return detail ? { line, detail } : null
}

/**
 * Sold outside the system (lib/sales/outside.ts): an ordinary shop sale, so the
 * website stock, the item and every sales figure follow the counter's path,
 * then handed over at once, because the buyer already has it. Never a terminal
 * push. A refusal (website down, sold online meanwhile, item changed) changes nothing.
 */
export async function recordOutsideSale(itemId: string, version: number, form: OutsideForm, requestId: string, actor: Actor): Promise<SaleResult> {
  const item = await getOpsStore().getItem(itemId)
  if (!item) return { ok: false, message: 'הפריט לא נמצא.' }
  if (item.version !== version) return { ok: false, message: 'הפריט השתנה מאז שהדף נטען. רעננו ונסו שוב.' }
  const built = outsideSaleInput(item, form)
  if (!built.ok) return built
  const r = await createShopSale(built.input, requestId, actor)
  if (!r.ok || r.replay) return r
  const detail = await getSalesStore().getSale(r.sale.id)
  const open = (detail?.lines ?? []).filter((l) => l.status === 'open')
  const failed = (await Promise.all(open.map((l) => handOverLine(l.id, actor)))).filter((h) => !h.ok || h.warning)
  const warning = [r.warning, ...failed.map((h) => h.warning ?? h.message)].filter(Boolean).join(' ') || undefined
  return { ...r, warning }
}

/**
 * Undo a mark-as-sold (a wrong tap): every unit comes back through the normal
 * return, and whatever was recorded as paid is recorded back as a refund, so the
 * sale nets to nothing in the figures. Only for a sale made by `recordOutsideSale`.
 */
export async function undoOutsideSale(saleId: string, requestId: string, actor: Actor): Promise<LineResult & { itemIds?: string[] }> {
  const sales = getSalesStore()
  const detail = await sales.getSale(saleId)
  if (!detail) return { ok: false, message: 'המכירה לא נמצאה.' }
  if (!isOutsideSale(detail.sale.note)) return { ok: false, message: 'רק סימון "נמכר מחוץ למערכת" מבטלים כאן. מכירה רגילה מחזירים בהחזרת פריט.' }
  const kept = detail.lines.filter((l) => keptQty(l) > 0)
  if (!kept.length) return { ok: false, message: 'הסימון כבר בוטל.' }
  const warnings: string[] = []
  for (const l of kept) {
    const r = await returnSaleUnits(l.id, keptQty(l), l.returnedQty, null, 'סומן נמכר בטעות', actor)
    if (!r.ok) return { ok: false, message: `הביטול לא נשמר: ${r.message}` }
    if (r.warning) warnings.push(r.warning)
  }
  const refund = outsideUndoRefund(detail.payments)
  if (refund) {
    const p = await recordPayment(saleId, { amountMinor: -refund.amountMinor, method: refund.method, note: 'ביטול סימון נמכר' }, `${requestId}:undo`, actor)
    if (!p.ok) warnings.push(`הפריט חזר למלאי, אבל התשלום שנרשם (${formatAgorot(refund.amountMinor)}) לא בוטל: ${p.message}`)
  }
  return { ok: true, message: 'הסימון בוטל: הפריט חזר למלאי.', warning: warnings.join(' ') || undefined, itemIds: kept.map((l) => l.itemId) }
}
