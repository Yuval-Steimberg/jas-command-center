'use server'

import { RedirectType, redirect } from 'next/navigation'
import { z } from 'zod'
import { getSession, userCan, type CurrentUser } from '@/lib/auth/session'
import { audit } from '@/lib/audit/audit'
import { getOpsStore } from '@/lib/ops'
import { runAct, formStr as str, formShekels, type ActionState } from '@/lib/ops/act'
import { runOpsSync } from '@/lib/sync/run'
import { upsertContact } from '@/lib/crm/service'
import { moveDelivery } from '@/lib/deliveries/service'
import { FULFILMENTS, MAX_COUPON, PAYMENT_METHODS, type PaymentMethod } from '@/lib/sales/model'
import { refundAfterReturn, returnReason } from '@/lib/sales/returns'
import { getSalesStore } from '@/lib/sales/store'
import { returnItem } from '@/lib/inventory/service'
import { publishInBackground } from '@/lib/inventory/publish-background'
import { formatAgorot } from '@/lib/money'
import { createShopSale, handOverLine, openSaleOf, recordOutsideSale, recordPayment, returnSaleUnits, setLineFulfilment, undoOutsideSale } from '@/lib/sales/service'
import { OUTSIDE_PAYMENTS, type OutsidePayment } from '@/lib/sales/outside'
import { failHe } from '@/lib/portal/he-messages'
import { websiteRefusalHe } from '@/lib/sales/website-refusal'
import { cancelTerminalCharge, growRefundsFor, refundOnGrow, startTerminalCharge } from '@/lib/sales/terminal'
import { stopwatch } from '@/lib/stopwatch'
import type { Sale } from '@/lib/sales/model'
import { FREE_QTY_MAX, FREE_TITLE_MAX } from '@/lib/sales/free-lines'

/** Run the website → command center sync now instead of waiting for the hourly sweep. Idempotent. */
export async function syncNowAction(_p: ActionState, _f: FormData): Promise<ActionState> {
  return runAct('inventory', ['inventory:operate'], 'ops.sync', 'sync:now', {}, async () => {
    // Publishing stops starting items 40 s in, so the button answers within the page's time limit.
    const r = await runOpsSync({ deadline: Date.now() + 40_000 })
    if (r.state === 'not_set_up') return { ok: false, message: r.message ?? 'Not set up.' }
    const bad = r.steps.filter((s) => s.state === 'error')
    return { ok: bad.length === 0, message: r.steps.map((s) => s.message).join(' '), warning: bad.length ? `${bad.length} step(s) failed; see below.` : undefined }
  }, ['/sales', '/inventory', '/crm', '/tasks', '/'])
}

// ── Shop sales (migration 0006) ───────────────────────────────────────────
// Every write goes through runAct (permission, audit requested, run, audit outcome).
// The same actions serve the console (/sales) and shop mode (/shop).

const uuid = z.string().uuid()
const actorOf = (u: CurrentUser) => ({ email: u.email, name: u.name })
const base = (f: FormData) => (f.get('base') === '/shop' ? '/shop' : '/sales')
const SALE_PATHS = ['/sales', '/shop', '/inventory', '/deliveries', '/crm']

const basket = z.object({
  requestId: z.string().min(8).max(100),
  contactId: z.string().uuid().nullable(),
  newContact: z.object({ name: z.string().max(200), phone: z.string().max(40), email: z.string().max(200) }).nullable(),
  note: z.string().max(1000).nullable(),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        version: z.number().int().positive().optional(),
        quantity: z.number().int().min(1).max(10_000),
        unitPriceMinor: z.number().int().min(0).max(100_000_000),
        fulfilment: z.enum(FULFILMENTS),
        address: z.string().max(300).nullable().optional(),
        scheduledFor: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
        timeWindow: z.string().max(60).nullable().optional(),
      }),
    )
    .max(50),
  /** Things without a code, typed at the counter (lib/sales/free-lines.ts). */
  freeLines: z
    .array(
      z.object({
        title: z.string().max(FREE_TITLE_MAX),
        category: z.string().max(60).nullable(),
        quantity: z.number().int().min(1).max(FREE_QTY_MAX),
        unitPriceMinor: z.number().int().min(1).max(100_000_000),
        fulfilment: z.enum(FULFILMENTS),
        address: z.string().max(300).nullable().optional(),
        scheduledFor: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
        timeWindow: z.string().max(60).nullable().optional(),
      }),
    )
    .max(50)
    .optional(),
  discountMinor: z.number().int().min(0).max(100_000_000).optional(),
  couponCode: z.string().max(MAX_COUPON).nullable().optional(),
  payment: z.object({ amountMinor: z.number().int().min(1).max(100_000_000), method: z.enum(PAYMENT_METHODS), note: z.string().max(300).nullable().optional() }).nullable(),
  /** Pay on the card terminal: the sale is created, then this amount is pushed to the terminal. Never with `payment`. */
  terminal: z.object({ amountMinor: z.number().int().min(1).max(100_000_000), device: z.string().max(100).nullable() }).nullable().optional(),
})

/** Checkout: the basket arrives as one JSON field built by the checkout screen. */
export async function createSaleAction(_p: ActionState, f: FormData): Promise<ActionState> {
  let parsed: z.infer<typeof basket>
  try {
    parsed = basket.parse(JSON.parse(String(f.get('basket') ?? '')))
  } catch {
    return { ok: false, message: 'The basket could not be read. Reload and try again.' }
  }
  const free = parsed.freeLines ?? []
  if (!parsed.lines.length && !free.length) return { ok: false, message: 'Add at least one item.' }
  if (parsed.lines.length + free.length > 50) return { ok: false, message: 'At most 50 lines in one sale.' }
  if (parsed.terminal && parsed.payment) return { ok: false, message: 'Pick one way to pay.' }
  let sold: Sale | null = null
  let fresh = false
  // Where one sale spends its time, kept on its audit rows (read by the production check's timing run).
  const sw = stopwatch()
  const res = await runAct('inventory', ['inventory:financial'], 'sale.create', `sale:${parsed.requestId}`, { lines: parsed.lines.length + free.length, freeLines: free.length, totalMinor: [...parsed.lines, ...free].reduce((a, l) => a + l.quantity * l.unitPriceMinor, 0) - (parsed.discountMinor ?? 0), discountMinor: parsed.discountMinor ?? 0, couponCode: parsed.couponCode?.trim() || null, paidMinor: parsed.payment?.amountMinor ?? 0 }, async (u) => {
    sw.lap('start')
    let contactId = parsed.contactId
    if (!contactId && parsed.newContact && (parsed.newContact.phone.trim() || parsed.newContact.email.trim())) {
      if (!parsed.newContact.name.trim()) return { ok: false, message: 'Give the new customer a name.' }
      if (!(await userCan('crm:write'))) return { ok: false, message: 'Your role cannot add customers; pick an existing one.' }
      const c = await upsertContact({ name: parsed.newContact.name, email: parsed.newContact.email || null, phone: parsed.newContact.phone || null, role: 'customer', source: 'in_store' })
      if (!c) return { ok: false, message: 'The new customer needs a valid phone or email.' }
      await audit(u, { action: c.created ? 'crm.contact.create' : 'crm.contact.update', product: 'crm', target: `contact:${c.contact.id}`, outcome: 'succeeded', detail: { via: 'sale', role: 'customer' } })
      contactId = c.contact.id
      sw.lap('new_contact')
    }
    if (!contactId && [...parsed.lines, ...free].some((l) => l.fulfilment === 'delivery')) return { ok: false, message: 'A delivery needs a customer to call. Pick or add one.' }
    const r = await createShopSale({ contactId, note: parsed.note, lines: parsed.lines, freeLines: free, discountMinor: parsed.discountMinor ?? 0, couponCode: parsed.couponCode?.trim() || null, payment: parsed.payment }, parsed.requestId, actorOf(u), sw)
    if (r.ok) {
      sold = r.sale
      fresh = !r.replay
    }
    return { ok: r.ok, message: r.message, warning: r.ok ? r.warning : undefined, ms: sw.ms() }
  }, SALE_PATHS)
  const sale = sold as Sale | null
  if (res.ok && sale && parsed.terminal) {
    // The sale stands either way; a refused push shows on the sale page with its retry form.
    const t = parsed.terminal
    const reqId = `${parsed.requestId}:terminal`
    const tw = stopwatch()
    let url: string | undefined
    const pushed = await runAct('inventory', ['inventory:financial'], 'sale.terminal_charge', `sale:${sale.id}`, { amountMinor: t.amountMinor, device: t.device, via: 'checkout' }, async (u) => {
      tw.lap('start')
      const r = await startTerminalCharge(sale.id, t.amountMinor, t.device, reqId, actorOf(u), { newSale: fresh ? sale : undefined, sw: tw })
      url = r.url
      return { ...r, ms: tw.ms() }
    }, SALE_PATHS)
    // Opening Grow's link is what pushes the amount to the terminal. Open it in THIS tab: a second tab
    // gets the seller's focus, iOS Safari then pauses this one, and the link never reaches it.
    // Grow's successUrl / cancelUrl bring the seller back to the sale.
    if (pushed.ok && url) redirect(url, RedirectType.replace)
  }
  if (res.ok && sale) redirect(`${base(f)}/sales/${sale.id}`.replace('/sales/sales/', '/sales/'))
  return res
}

/** A pickup was collected; a delivery line is closed through its delivery (which also closes the delivery). */
export async function handOverAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const id = uuid.safeParse(f.get('lineId'))
  if (!id.success) return { ok: false, message: 'Invalid line.' }
  return runAct('inventory', ['inventory:operate'], 'sale.handover', `sale_line:${id.data}`, {}, async (u) => {
    const ops = getOpsStore()
    const open = (await ops.listDeliveries({ saleLineIds: [id.data] })).find((d) => d.status === 'planned' || d.status === 'out' || d.status === 'failed')
    if (open) return moveDelivery(open, 'done', null, actorOf(u), false)
    return handOverLine(id.data, actorOf(u))
  }, SALE_PATHS)
}

export async function lineFulfilmentAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const id = uuid.safeParse(f.get('lineId'))
  const to = z.enum(FULFILMENTS).safeParse(f.get('to'))
  if (!id.success || !to.success) return { ok: false, message: 'Invalid request.' }
  const date = str(f, 'date', 10)
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, message: 'Pick the date from the calendar.' }
  return runAct('inventory', ['inventory:operate'], 'sale.fulfilment', `sale_line:${id.data}`, { to: to.data, date }, (u) =>
    setLineFulfilment(id.data, to.data, { address: str(f, 'address', 300), scheduledFor: date, timeWindow: str(f, 'window', 60) }, actorOf(u)),
  SALE_PATHS)
}

export async function returnLineAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const id = uuid.safeParse(f.get('lineId'))
  const units = Number(f.get('units') || 1)
  const expect = Number(f.get('returned'))
  if (!id.success || !Number.isInteger(units) || units < 1) return { ok: false, message: 'Invalid request.' }
  const reason = str(f, 'reason', 500)
  if (!reason || reason.length < 3) return { ok: false, message: 'Say why it came back.' }
  const loc = uuid.safeParse(f.get('locationId'))
  return runAct('inventory', ['inventory:financial'], 'sale.return', `sale_line:${id.data}`, { units, reason }, (u) =>
    returnSaleUnits(id.data, units, Number.isInteger(expect) ? expect : null, loc.success ? loc.data : null, reason, actorOf(u)),
  SALE_PATHS)
}

/** A payment or a refund, recorded by hand. One form load = one request id, so a double click records once. */
export async function paymentAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const id = uuid.safeParse(f.get('saleId'))
  const amount = formShekels(f, 'amount')
  const method = z.enum(PAYMENT_METHODS).safeParse(f.get('method'))
  const requestId = String(f.get('requestId') ?? '')
  if (!id.success || !method.success || requestId.length < 8) return { ok: false, message: 'Invalid request.' }
  if (!amount || Number.isNaN(amount)) return { ok: false, message: 'Enter the amount in ₪.' }
  const refund = f.get('kind') === 'refund'
  return runAct('inventory', ['inventory:financial'], refund ? 'sale.refund' : 'sale.payment', `sale:${id.data}`, { amountMinor: refund ? -amount : amount, method: method.data }, (u) =>
    recordPayment(id.data, { amountMinor: refund ? -amount : amount, method: method.data, note: str(f, 'note', 300) }, requestId, actorOf(u)),
  SALE_PATHS)
}

// ── Card terminal (migration 0007) ────────────────────────────────────────
// Pushing an amount moves no money by itself: Grow's server update records the payment
// (lib/sales/terminal.ts). Same permission as recording a payment by hand.

export async function terminalChargeAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const id = uuid.safeParse(f.get('saleId'))
  const amount = formShekels(f, 'amount')
  const requestId = String(f.get('requestId') ?? '')
  const device = str(f, 'device', 100)
  if (!id.success || requestId.length < 8) return { ok: false, message: 'Invalid request.' }
  if (!amount || Number.isNaN(amount)) return { ok: false, message: 'Enter the amount in ₪.' }
  return runAct('inventory', ['inventory:financial'], 'sale.terminal_charge', `sale:${id.data}`, { amountMinor: amount, device }, (u) =>
    startTerminalCharge(id.data, amount, device, requestId, actorOf(u)),
  SALE_PATHS)
}

export async function terminalCancelAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const id = uuid.safeParse(f.get('chargeId'))
  if (!id.success) return { ok: false, message: 'Invalid request.' }
  return runAct('inventory', ['inventory:financial'], 'sale.terminal_cancel', `terminal_charge:${id.data}`, {}, () => cancelTerminalCharge(id.data), SALE_PATHS)
}

// ── Shop-mode return (/shop/return) ───────────────────────────────────────
// One tap: the units go back to stock (same SQL as the sale page's return: line,
// item and movement together, website stock raised for a listed lot), then the
// refund the customer is owed is recorded on the sale, then a returned item
// marked for the website goes back up by itself. Each step is its own audited write.

const METHOD_HE: Record<PaymentMethod, string> = { cash: 'במזומן', card: 'באשראי', bit: 'בביט', transfer: 'בהעברה', grow_link: 'ב-Grow', other: 'בדרך אחרת' }
const HOW_HE: Record<PaymentMethod, string> = {
  cash: 'מוציאים את הכסף מהקופה.',
  card: 'את הזיכוי עצמו עושים במסוף האשראי או ב-Grow.',
  bit: 'מחזירים בביט.',
  transfer: 'מעבירים לחשבון הלקוח/ה.',
  grow_link: 'את הזיכוי עצמו עושים ב-Grow.',
  other: '',
}
const RETURN_PATHS = [...SALE_PATHS, '/shop/return']

export async function shopReturnAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const reason = returnReason(str(f, 'reasonChoice', 60), str(f, 'reasonNote', 400))
  if (!reason) return { ok: false, message: 'בחרו סיבה או כתבו במילים למה הפריט חזר.' }
  const lineId = uuid.safeParse(f.get('lineId'))
  const itemId = uuid.safeParse(f.get('itemId'))
  if (!lineId.success) {
    // Sold outside the till (website order, or a sale from before the shop sales tables): the item alone comes back.
    const version = Number(f.get('version'))
    if (!itemId.success || !Number.isInteger(version)) return { ok: false, message: 'בקשה לא תקינה. רעננו את הדף.' }
    const open = await openSaleOf({ id: itemId.data }).catch(() => null)
    if (open) return { ok: false, message: `הפריט נמכר בקופה במכירה ${open.detail.sale.number}. רעננו את הדף כדי להחזיר אותו דרך המכירה.` }
    const r = await runAct('inventory', ['inventory:financial'], 'inventory.return', `item:${itemId.data}`, { reason, via: 'shop_return' }, (u) =>
      returnItem(itemId.data, version, null, reason, actorOf(u)),
    RETURN_PATHS)
    if (!r.ok) return { ok: false, message: `ההחזרה לא נשמרה: ${r.message}` }
    await publishInBackground(itemId.data)
    const web = f.get('channel') === 'website'
    return { ok: true, message: `הפריט חזר למלאי. ${web ? 'הוא נמכר באתר: את הזיכוי ללקוח/ה עושים ב-Grow.' : 'אם הלקוח/ה שילם/ה, מחזירים את הכסף בקופה או ב-Grow.'}` }
  }

  const units = Number(f.get('units') || 1)
  const expect = Number(f.get('returned'))
  const requestId = String(f.get('requestId') ?? '')
  const viaGrow = f.get('refund') === 'grow'
  const refund = f.get('refund') === 'none' || viaGrow ? null : z.enum(PAYMENT_METHODS).safeParse(f.get('refund'))
  if (!Number.isInteger(units) || units < 1 || requestId.length < 8 || (refund && !refund.success)) return { ok: false, message: 'בקשה לא תקינה. רעננו את הדף.' }
  const method = refund?.success ? refund.data : null
  // A card refund through Grow moves real money: checked before anything changes (GROW_REFUNDS, and the owner only in test mode).
  if (viaGrow) {
    const me = await getSession().catch(() => null)
    if (!me || !growRefundsFor(me.user.role)) return { ok: false, message: 'זיכוי דרך Grow לא פתוח לך. בחרו דרך אחרת להחזיר את הכסף.' }
  }

  // The refund is what this return adds to what the sale has overpaid, read from the sale as stored now
  // (never from the browser), so it is never more than was paid and never sweeps up an earlier return.
  const before = await getSalesStore().getLine(lineId.data).then((l) => (l ? getSalesStore().getSale(l.saleId) : null))
  const owed = before ? refundAfterReturn(before.sale, before.lines, before.payments, lineId.data, units) : 0
  const r = await runAct('inventory', ['inventory:financial'], 'sale.return', `sale_line:${lineId.data}`, { units, reason, via: 'shop_return' }, (u) =>
    returnSaleUnits(lineId.data, units, Number.isInteger(expect) ? expect : null, null, reason, actorOf(u)),
  RETURN_PATHS)
  if (!r.ok) return { ok: false, message: `ההחזרה לא נשמרה: ${r.message}` }
  const back = units === 1 ? 'הפריט חזר למלאי.' : `${units} יחידות חזרו למלאי.`
  const warnings: string[] = r.warning ? [r.warning] : []
  let money: string
  const detail = before
  if (!detail) {
    money = 'בדקו את ההחזר הכספי בדף המכירה.'
  } else if (owed === 0) {
    money = 'אין כסף להחזיר: לא שולם על המכירה יותר ממה שנשאר בה.'
  } else if (!method) {
    money = `לא נרשם החזר כספי. אם מחזירים ${formatAgorot(owed)}, רושמים את זה בדף המכירה ${detail.sale.number}.`
  } else if (viaGrow) {
    // Grow first; the refund is recorded on the sale only once Grow said it refunded (refundOnGrow).
    const g = await runAct('inventory', ['inventory:financial'], 'sale.grow_refund', `sale:${detail.sale.id}`, { amountMinor: -owed, via: 'shop_return' }, async (u) => {
      const res = await refundOnGrow(detail.sale.id, owed, `${requestId}:${lineId.data}`, actorOf(u))
      return { ok: res.ok, message: res.message }
    }, RETURN_PATHS)
    if (g.ok) money = g.message ?? ''
    else {
      money = ''
      warnings.push(`הפריט חזר למלאי, אבל הכסף לא הוחזר: ${g.message} אם מזכים במסופון או ב-Grow ידנית, רושמים את ההחזר בדף המכירה ${detail.sale.number}.`)
    }
  } else {
    const p = await runAct('inventory', ['inventory:financial'], 'sale.refund', `sale:${detail.sale.id}`, { amountMinor: -owed, method, via: 'shop_return' }, (u) =>
      recordPayment(detail.sale.id, { amountMinor: -owed, method, note: `החזרה: ${reason}`.slice(0, 300) }, `${requestId}:${lineId.data}`, actorOf(u)),
    RETURN_PATHS)
    if (p.ok) money = `נרשם החזר של ${formatAgorot(owed)} ${METHOD_HE[method]}. ${HOW_HE[method]}`.trim()
    else {
      money = ''
      warnings.push(`הפריט חזר, אבל ההחזר הכספי לא נרשם (${p.message}). רשמו אותו בדף המכירה ${detail.sale.number}.`)
    }
  }
  const returnedItem = detail?.lines.find((l) => l.id === lineId.data)?.itemId
  if (returnedItem) await publishInBackground(returnedItem)
  return { ok: true, message: [back, money].filter(Boolean).join(' '), warning: warnings.join(' ') || undefined }
}

// ── Sold outside the system (yuval, 2026-12-26) ──────────────────────────
const ITEM_PATHS = (id: string) => [...RETURN_PATHS, `/shop/items/${id}`, `/inventory/${id}`]

/** Price as typed: empty = the asking price, "0" allowed (given away / not known). */
function typedPrice(f: FormData, fallback: number): number | null {
  const raw = String(f.get('price') ?? '').replace(/[₪,\s]/g, '')
  if (!raw) return fallback
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null
  const n = Math.round(Number(raw) * 100)
  return n <= 100_000_000 ? n : null
}

/** Item page: "נמכר מחוץ למערכת". One shop sale, handed over at once, never the terminal. */
export async function markSoldOutsideAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const id = uuid.safeParse(f.get('id'))
  const version = Number(f.get('version'))
  const requestId = String(f.get('requestId') ?? '')
  const payment = String(f.get('payment') ?? 'unknown')
  if (!id.success || !Number.isInteger(version) || requestId.length < 8 || !(OUTSIDE_PAYMENTS as readonly string[]).includes(payment)) return { ok: false, message: 'בקשה לא תקינה. רעננו את הדף.' }
  const item = await getOpsStore().getItem(id.data).catch(() => null)
  if (!item) return { ok: false, message: 'הפריט לא נמצא.' }
  const unitPriceMinor = typedPrice(f, item.priceMinor ?? 0)
  if (unitPriceMinor == null) return { ok: false, message: 'מחיר המכירה לא תקין. כתבו מספר בשקלים, למשל 450.' }
  const units = Number(f.get('units') || 1)
  const r = await runAct('inventory', ['inventory:financial'], 'sale.outside', `item:${id.data}`, { units, unitPriceMinor, payment, via: 'item_page' }, (u) =>
    recordOutsideSale(id.data, version, { units, unitPriceMinor, payment: payment as OutsidePayment, note: str(f, 'note', 300) }, requestId, actorOf(u)),
  ITEM_PATHS(id.data))
  if (!r.ok) return { ok: false, message: /^לא נמכר|^[\u0590-\u05FF]/.test(r.message ?? '') ? r.message! : failHe(websiteRefusalHe(r.message ?? ''), 'לא סומן כנמכר:') }
  const all = units >= item.quantity
  return { ok: true, message: `${all ? 'סומן כנמכר' : `${units} יחידות סומנו כנמכרות`}. המלאי עודכן${item.websiteProductId != null && item.status === 'listed' ? ' והאתר כבר לא מוכר אותו' : ''}. טעות? "ביטול הסימון" מחזיר אותו.`, warning: r.warning ? failHe(r.warning, 'שימו לב:') : undefined }
}

/** Undo a mark-as-sold: the units come back, the recorded payment is recorded back as a refund. */
export async function undoOutsideSaleAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const saleId = uuid.safeParse(f.get('saleId'))
  const requestId = String(f.get('requestId') ?? '')
  if (!saleId.success || requestId.length < 8) return { ok: false, message: 'בקשה לא תקינה. רעננו את הדף.' }
  let items: string[] = []
  const r = await runAct('inventory', ['inventory:financial'], 'sale.outside_undo', `sale:${saleId.data}`, { via: 'item_page' }, async (u) => {
    const x = await undoOutsideSale(saleId.data, requestId, actorOf(u))
    items = x.itemIds ?? []
    return x
  }, [...RETURN_PATHS, '/shop/items'])
  if (r.ok) for (const i of items) await publishInBackground(i)
  return r
}
