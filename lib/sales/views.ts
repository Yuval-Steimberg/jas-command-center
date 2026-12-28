import 'server-only'
import { randomUUID } from 'node:crypto'
import { getOpsStore } from '@/lib/ops'
import { contactLabel, locationLabels } from '@/lib/ops/views'
import type { CheckoutItem } from '@/components/sales/checkout'
import { getSalesStore, type SaleDetail } from './store'
import type { Item } from '@/lib/ops/types'
import { buildHandovers, type Handover } from './handovers'
import { keptQty, saleMoney, type PaymentMethod, type Sale, type SaleMoney } from './model'
import { refundMethodOf, refundTable } from './returns'
import { growRefundOptions } from './terminal'
import { codeInLink, fromHebrewLayout, itemIdInLink, looksLikeCode } from '@/lib/inventory/scan-code'
import { skuCandidates } from '@/lib/inventory/model'
import { israelDate } from '@/lib/time'

/** What the checkout screen needs: every sellable item, the customer list and a fresh request id. */
export async function checkoutData(opts: { crm: boolean; pii: boolean }) {
  const store = getOpsStore()
  const [items, locations, contacts] = await Promise.all([
    store.listItems({ statuses: ['in_storage', 'listed', 'reserved'], limit: 2000 }),
    store.listLocations(),
    opts.crm ? store.listContacts({ limit: 1000 }) : Promise.resolve([]),
  ])
  const labels = locationLabels(locations)
  const sellable: CheckoutItem[] = items
    .filter((i) => i.quantity > 0)
    .map((i) => ({
      id: i.id, sku: i.sku, previousSku: i.previousSku ?? null, title: i.title, category: i.category, colors: i.colors ?? null, material: i.material, photoUrl: i.photoUrl, priceMinor: i.priceMinor,
      quantity: i.quantity, kind: i.kind, status: i.status as CheckoutItem['status'], version: i.version, location: i.locationId ? labels.get(i.locationId) ?? null : null,
    }))
  return { items: sellable, contacts: contacts.map((c) => ({ id: c.id, label: contactLabel(c, opts.pii) })), requestId: randomUUID() }
}

export interface SaleView extends SaleDetail {
  items: Map<string, Item>
  contactName: string | null
  /** Open/planned deliveries by line id. */
  deliveries: Map<string, { id: string; status: string; scheduledFor: string | null }>
}

export async function saleView(id: string, opts: { crm: boolean; pii: boolean }): Promise<SaleView | null> {
  const detail = await getSalesStore().getSale(id)
  if (!detail) return null
  const ops = getOpsStore()
  const [items, contact, deliveries] = await Promise.all([
    Promise.all([...new Set(detail.lines.map((l) => l.itemId))].map((i) => ops.getItem(i))),
    detail.sale.contactId && opts.crm ? ops.getContact(detail.sale.contactId) : Promise.resolve(null),
    detail.lines.length ? ops.listDeliveries({ saleLineIds: detail.lines.map((l) => l.id) }) : Promise.resolve([]),
  ])
  return {
    ...detail,
    items: new Map(items.filter((i): i is Item => !!i).map((i) => [i.id, i])),
    contactName: contact ? contactLabel(contact, opts.pii) : null,
    deliveries: new Map(deliveries.filter((d) => d.saleLineId && d.status !== 'cancelled').map((d) => [d.saleLineId!, { id: d.id, status: d.status, scheduledFor: d.scheduledFor }])),
  }
}

export interface HandoverQueue {
  list: Handover[]
  /** Name and phone by contact id: names only with `pii`, nothing without `crm`. */
  contacts: Map<string, { name: string; phone: string | null }>
}

/** Everything sold and not yet handed over (see handovers.ts), with who is waiting for it. */
export async function handoverQueue(opts: { crm: boolean; pii: boolean }, today = israelDate()): Promise<HandoverQueue> {
  const st = getSalesStore()
  const ops = getOpsStore()
  const [lines, deliveries] = await Promise.all([st.openLines(300), ops.listDeliveries({ statuses: ['planned', 'out', 'failed'], limit: 300 })])
  const itemIds = [...new Set([...lines.map((l) => l.itemId), ...deliveries.map((d) => d.itemId).filter((x): x is string => !!x)])]
  const [sales, items] = await Promise.all([
    lines.length ? st.listSales({ ids: [...new Set(lines.map((l) => l.saleId))] }) : Promise.resolve([]),
    itemIds.length ? ops.listItems({ ids: itemIds, limit: itemIds.length }) : Promise.resolve([]),
  ])
  const list = buildHandovers({ lines, deliveries, sales, items }, today)
  const contactIds = [...new Set(list.map((h) => h.contactId).filter((x): x is string => !!x))]
  const rows = opts.crm && contactIds.length ? await ops.listContacts({ ids: contactIds, limit: contactIds.length }) : []
  return { list, contacts: new Map(rows.map((c) => [c.id, { name: opts.pii ? c.fullName : contactLabel(c, false), phone: opts.pii ? c.phone : null }])) }
}

export interface SaleRow {
  sale: Sale
  money: SaleMoney
  units: number
  openLines: number
  /** The customer's name with `pii`, a placeholder without; null for a walk-in. */
  customer: string | null
}

/** The newest shop sales with their money and handover state: the ONE read behind the console's and the shop's sales lists. */
export async function recentSales(opts: { crm: boolean; pii: boolean; limit?: number }, customerWord = 'Customer'): Promise<SaleRow[]> {
  const st = getSalesStore()
  const sales = await st.listSales({ limit: opts.limit ?? 50 })
  const ids = sales.map((x) => x.id)
  const contactIds = [...new Set(sales.map((x) => x.contactId).filter((x): x is string => !!x))]
  const [lines, payments, contacts] = await Promise.all([
    ids.length ? st.linesOf(ids) : Promise.resolve([]),
    ids.length ? st.paymentsOf(ids) : Promise.resolve([]),
    opts.crm && contactIds.length ? getOpsStore().listContacts({ ids: contactIds, limit: contactIds.length }) : Promise.resolve([]),
  ])
  const names = new Map(contacts.map((c) => [c.id, opts.pii ? c.fullName : customerWord]))
  return sales.map((sale) => {
    const ls = lines.filter((l) => l.saleId === sale.id)
    return {
      sale,
      money: saleMoney(sale, ls, payments.filter((p) => p.saleId === sale.id)),
      units: ls.reduce((a, l) => a + l.quantity, 0),
      openLines: ls.filter((l) => l.status === 'open').length,
      customer: sale.contactId ? names.get(sale.contactId) ?? customerWord : null,
    }
  })
}

// ── Shop-mode returns (/shop/return) ───────────────────────────────────────

export interface ReturnCandidate {
  item: Pick<Item, 'id' | 'sku' | 'title' | 'photoUrl' | 'status' | 'version' | 'soldChannel' | 'soldAt' | 'websiteOrderNumber'>
  /** The till sale it came from, with what the customer still has; null = sold outside the till (website, or before 0006). */
  sale: { id: string; number: string; at: string; lineId: string; kept: number; returned: number; refunds: number[]; method: PaymentMethod; grow: (string | null)[] | null } | null
}

export type ReturnSearch = { candidates: ReturnCandidate[]; inStock: Pick<Item, 'id' | 'sku' | 'title'>[] }

/**
 * What can be returned. No query: the newest till sales whose items are still
 * with the customer. A scanned/typed code: that item. Words: sold items whose
 * name matches. Each item is returned through its till sale when it has one
 * (so the sale, the refund and the sales figures stay right), else through
 * the item (website or older sales; the refund happens in Grow or at the till).
 */
export async function returnSearch(q: string, today = new Date(), opts: { grow?: boolean } = {}): Promise<ReturnSearch> {
  const ops = getOpsStore()
  const st = getSalesStore()
  // A scanner on a Hebrew keyboard types Hebrew letters for the code's keys; a typed name stays as typed.
  const text = q.trim().slice(0, 120)
  let items: Item[]
  if (!text) {
    const since = new Date(today.getTime() - 120 * 86_400_000).toISOString()
    const sales = await st.listSales({ since, limit: 200 })
    const lines = sales.length ? (await st.linesOf(sales.map((s) => s.id))).filter((l) => keptQty(l) > 0) : []
    const order = new Map(sales.map((s, i) => [s.id, i]))
    const ids = [...new Set(lines.sort((a, b) => order.get(a.saleId)! - order.get(b.saleId)! || a.position - b.position).map((l) => l.itemId))].slice(0, 30)
    items = ids.length ? await ops.listItems({ ids, limit: ids.length }) : []
    items.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
  } else if (looksLikeCode(text)) {
    const code = fromHebrewLayout(text)
    const id = itemIdInLink(code)
    let hit = id ? await ops.getItem(id) : null
    for (const sku of id ? [] : skuCandidates(codeInLink(code) ?? code)) {
      if (hit) break
      hit = await ops.getItemBySku(sku)
    }
    items = hit ? [hit] : []
  } else {
    items = await ops.listItems({ q: text, statuses: ['sold', 'delivered'], limit: 20 })
  }
  if (!items.length) return { candidates: [], inStock: [] }

  const lines = (await st.linesForItems(items.map((i) => i.id))).filter((l) => keptQty(l) > 0)
  const saleIds = [...new Set(lines.map((l) => l.saleId))]
  const [sales, allLines, payments] = saleIds.length
    ? await Promise.all([st.listSales({ ids: saleIds, limit: saleIds.length }), st.linesOf(saleIds), st.paymentsOf(saleIds)])
    : [[], [], []]
  const saleById = new Map(sales.map((s) => [s.id, s]))
  const candidates: ReturnCandidate[] = []
  const inStock: ReturnSearch['inStock'] = []
  for (const it of items) {
    const line = lines.filter((l) => l.itemId === it.id && saleById.has(l.saleId)).sort((a, b) => saleById.get(b.saleId)!.createdAt.localeCompare(saleById.get(a.saleId)!.createdAt))[0]
    const pick = { id: it.id, sku: it.sku, title: it.title, photoUrl: it.photoUrl, status: it.status, version: it.version, soldChannel: it.soldChannel, soldAt: it.soldAt, websiteOrderNumber: it.websiteOrderNumber }
    if (line) {
      const s = saleById.get(line.saleId)!
      const ls = allLines.filter((l) => l.saleId === s.id)
      const ps = payments.filter((p) => p.saleId === s.id)
      const refunds = refundTable(s, ls, ps, line.id)
      // Card refund through Grow (when allowed): per unit count, null = Grow can refund it, else why not.
      const grow = opts.grow && ps.some((p) => p.method === 'card' && p.amountMinor > 0) ? await growRefundOptions(s.id, refunds, ps) : null
      candidates.push({ item: pick, sale: { id: s.id, number: s.number, at: s.createdAt, lineId: line.id, kept: keptQty(line), returned: line.returnedQty, refunds, method: refundMethodOf(ps), grow } })
    } else if (it.status === 'sold' || it.status === 'delivered') {
      candidates.push({ item: pick, sale: null })
    } else {
      inStock.push({ id: it.id, sku: it.sku, title: it.title })
    }
  }
  return { candidates, inStock }
}
