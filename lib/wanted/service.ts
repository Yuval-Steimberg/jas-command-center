import 'server-only'
import { getOpsStore } from '@/lib/ops'
import { formatDay } from '@/lib/format'
import { AVAILABLE } from '@/lib/inventory/model'
import { touchContact, upsertContact } from '@/lib/crm/service'
import { normalizePhone } from '@/lib/crm/model'
import type { Contact, Item } from '@/lib/ops/types'
import type { ActResult } from '@/lib/ops/act'
import { getWantedStore } from './store'
import { CLOSE_REASON_HE, checkWanted, expiresAt, isLive, matchAll, offerLink, offerText, requestsFor, type CloseReason, type WantedDays, type WantedInput, type WantedRequest } from './model'

export type Actor = { email: string; name: string }

/** Who a request belongs to, as the seller needs it to write: name and phone (crm:read_pii pages only). */
async function contactsOf(ids: string[]): Promise<Map<string, Contact>> {
  const uniq = [...new Set(ids)]
  const map = new Map<string, Contact>()
  for (let i = 0; i < uniq.length; i += 150) {
    for (const c of await getOpsStore().listContacts({ ids: uniq.slice(i, i + 150), limit: 150 })) map.set(c.id, c)
  }
  return map
}

export interface WantedRow {
  request: WantedRequest
  contact: Contact | null
  live: boolean
  sent: number
  fresh: { item: Item; why: string[]; link: string | null }[]
}

/** The whole list: live requests with their new matches first, then the rest. */
export async function loadWanted(now = Date.now()): Promise<WantedRow[]> {
  const store = getWantedStore()
  const [requests, offers, items] = await Promise.all([store.list(), store.listOffers(), getOpsStore().listItems({ statuses: AVAILABLE, limit: 5000 })])
  const contacts = await contactsOf(requests.map((r) => r.contactId))
  const matched = new Map(matchAll(requests, items, offers, now).map((m) => [m.request.id, m]))
  const sent = new Map<string, number>()
  for (const o of offers) if (o.kind === 'sent') sent.set(o.wantedId, (sent.get(o.wantedId) ?? 0) + 1)
  const rows = requests.map((request): WantedRow => {
    const contact = contacts.get(request.contactId) ?? null
    const m = matched.get(request.id)
    return {
      request,
      contact,
      live: isLive(request, now),
      sent: sent.get(request.id) ?? 0,
      fresh: (m?.fresh ?? []).map(({ item, why }) => ({ item, why, link: contact ? offerLink(contact.phone, offerText(request, contact.fullName, item)) : null })),
    }
  })
  const rank = (r: WantedRow) => (r.live ? (r.fresh.length ? 0 : 1) : 2)
  return rows.sort((a, b) => rank(a) - rank(b) || b.request.createdAt.localeCompare(a.request.createdAt))
}

/** How many live requests have an item waiting to be offered (the shop home's count). */
export async function freshCount(now = Date.now()): Promise<number> {
  const store = getWantedStore()
  const [requests, offers] = await Promise.all([store.list(), store.listOffers()])
  const live = requests.filter((r) => isLive(r, now))
  if (!live.length) return 0
  const items = await getOpsStore().listItems({ statuses: AVAILABLE, limit: 5000 })
  return matchAll(live, items, offers, now).filter((m) => m.fresh.length > 0).length
}

/** The live requests one item fits, with the ready WhatsApp link (the item page). */
export async function requestsForItem(item: Item, now = Date.now()) {
  const store = getWantedStore()
  const [requests, offers] = await Promise.all([store.list(), store.listOffers()])
  const hits = requestsFor(item, requests, offers, now)
  if (!hits.length) return []
  const contacts = await contactsOf(hits.map((h) => h.request.contactId))
  return hits.map(({ request, why }) => {
    const contact = contacts.get(request.contactId) ?? null
    return { request, contact, why, link: contact ? offerLink(contact.phone, offerText(request, contact.fullName, item)) : null }
  })
}

export async function createWanted(i: WantedInput, by: Actor): Promise<ActResult & { id?: string }> {
  const problem = checkWanted(i)
  if (problem) return { ok: false, message: problem }
  const found = await upsertContact({ name: i.name, email: null, phone: normalizePhone(i.phone), role: 'customer', source: 'in_store' })
  if (!found) return { ok: false, message: 'מספר הטלפון לא תקין.' }
  // The same customer asking for the same thing twice (a double tap, or asked again) stays one request.
  const same = (await getWantedStore().list()).find((x) => x.contactId === found.contact.id && isLive(x) && x.what.trim() === i.what.trim())
  if (same) return { ok: true, message: `ל${found.contact.fullName} כבר יש בקשה פעילה לזה, עד ${formatDay(same.expiresAt)}.`, id: same.id }
  const now = new Date().toISOString()
  const r = await getWantedStore().create({
    contactId: found.contact.id,
    what: i.what.trim().slice(0, 300),
    category: i.category,
    colour: i.colour,
    maxPriceMinor: i.maxPriceMinor,
    notes: i.notes,
    consentAt: now,
    consentBy: by.email,
    expiresAt: expiresAt(i.days as WantedDays),
    createdBy: by.email,
  })
  await touchContact(found.contact.id, { channel: 'in_person', direction: 'in', summary: `מחפש/ת: ${r.what}. הסכים/ה שנפנה בוואטסאפ כשיגיע פריט מתאים (עד ${formatDay(r.expiresAt)}).`, refKind: 'wanted', refId: r.id }, by.email)
  const existing = found.created ? '' : ' הלקוח/ה כבר היה/תה ברשימת הלקוחות, הבקשה נוספה לכרטיס שלו/ה.'
  return { ok: true, message: `הבקשה נשמרה.${existing}`, id: r.id }
}

/**
 * The seller opened WhatsApp with this item (sent), or ruled it out (dismissed).
 * Either way it is not suggested again for this request. A sent offer goes on
 * the customer's timeline, once per request + item.
 */
export async function recordOffer(wantedId: string, itemId: string, kind: 'sent' | 'dismissed', by: Actor): Promise<ActResult> {
  const store = getWantedStore()
  const [r, item] = await Promise.all([store.get(wantedId), getOpsStore().getItem(itemId)])
  if (!r || !item) return { ok: false, message: 'הבקשה או הפריט לא נמצאו.' }
  await store.addOffer({ wantedId, itemId, kind, byEmail: by.email })
  if (kind === 'sent') {
    await touchContact(r.contactId, { channel: 'whatsapp', direction: 'out', summary: `הוצע בוואטסאפ (מחפשים: ${r.what}): ${item.sku} ${item.title}`, refKind: 'wanted_offer', refId: `${wantedId}:${itemId}` }, by.email)
    return { ok: true, message: `נרשם שהצעת את ${item.sku}.` }
  }
  return { ok: true, message: `${item.sku} לא יוצע שוב לבקשה הזו.` }
}

export async function closeWanted(id: string, expectedUpdatedAt: string, reason: CloseReason, by: Actor): Promise<ActResult> {
  const store = getWantedStore()
  const r = await store.update(id, expectedUpdatedAt, { status: 'closed', closeReason: reason })
  await touchContact(r.contactId, { channel: 'note', direction: 'none', summary: `בקשת ״מחפשים״ נסגרה: ${r.what} (${CLOSE_REASON_HE[reason]}).`, refKind: 'wanted_close', refId: `${r.id}:${r.updatedAt}` }, by.email)
  return { ok: true, message: 'הבקשה נסגרה.' }
}

/** Another N days from today, reopened if it was closed. Only with the customer's renewed agreement (the form says so). */
export async function renewWanted(id: string, expectedUpdatedAt: string, days: WantedDays, by: Actor): Promise<ActResult> {
  const store = getWantedStore()
  const r = await store.update(id, expectedUpdatedAt, { status: 'open', closeReason: null, expiresAt: expiresAt(days) })
  await touchContact(r.contactId, { channel: 'note', direction: 'none', summary: `בקשת ״מחפשים״ חודשה עד ${formatDay(r.expiresAt)}: ${r.what}.`, refKind: 'wanted_renew', refId: `${r.id}:${r.updatedAt}` }, by.email)
  return { ok: true, message: `הבקשה פעילה עד ${formatDay(r.expiresAt)}.` }
}

