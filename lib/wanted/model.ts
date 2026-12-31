import type { Item } from '../ops/types'
import { AVAILABLE } from '../inventory/model'
import { ITEM_CATEGORIES, toItemCategory, type ItemCategory } from '../inventory/categories'
import { mainColour } from '../inventory/breakdown'
import { normalizePhone, whatsappLink } from '../crm/model'
import { formatAgorot } from '../money'

/**
 * "מחפשים" (yuval, 2026-12-31): a customer asks for something we do not have,
 * and the seller hears about it when a matching item is on the floor. Pure.
 *
 * - A request needs the customer's agreement to be contacted (consentAt/By),
 *   an Israeli mobile (the message goes by WhatsApp) and an end date: an old
 *   wish is not a standing permission to write to someone.
 * - Nothing is sent by the system. The seller opens WhatsApp with the text
 *   filled in and sends it from their own phone; tapping the button records
 *   that the item was offered, so it is not suggested again.
 * - Matching is conservative and explainable: the category when one was
 *   chosen, otherwise a word of the request in the item's name, description,
 *   category or material; the colour family and the price ceiling when given.
 */

export const WANTED_DAYS = [30, 90, 180] as const
export type WantedDays = (typeof WANTED_DAYS)[number]
export const DEFAULT_WANTED_DAYS: WantedDays = 90
export const isWantedDays = (v: unknown): v is WantedDays => WANTED_DAYS.includes(Number(v) as WantedDays)

export const CLOSE_REASONS = ['bought', 'not_needed', 'no_contact'] as const
export type CloseReason = (typeof CLOSE_REASONS)[number]
export const CLOSE_REASON_HE: Record<CloseReason, string> = { bought: 'מצא/ה וקנה/תה', not_needed: 'כבר לא צריך', no_contact: 'ביקש/ה לא לפנות' }

export interface WantedRequest {
  id: string
  contactId: string
  what: string
  category: ItemCategory | null
  /** A colour family (as `mainColour` names it), or null for any colour. */
  colour: string | null
  maxPriceMinor: number | null
  notes: string | null
  consentAt: string
  consentBy: string
  status: 'open' | 'closed'
  closeReason: CloseReason | null
  expiresAt: string
  createdBy: string
  createdAt: string
  updatedAt: string
}

export interface WantedOffer {
  wantedId: string
  itemId: string
  /** sent = the seller opened WhatsApp with this item; dismissed = not a fit. */
  kind: 'sent' | 'dismissed'
  at: string
  byEmail: string
}

/** Open and not past its end date: the only requests that match anything. */
export const isLive = (r: Pick<WantedRequest, 'status' | 'expiresAt'>, now = Date.now()) => r.status === 'open' && Date.parse(r.expiresAt) > now

export const expiresAt = (days: WantedDays, from = Date.now()) => new Date(from + days * 86_400_000).toISOString()

const strip = (s: string) => s.replace(/[֑-ׇ]/g, '').replace(/[׳'"`״]/g, '').toLowerCase()

/** Words that say nothing about WHICH item: sizes, fillers, the colour (matched on its own). */
const STOP = new Set([
  'של', 'עם', 'או', 'גם', 'בלי', 'לא', 'כמו', 'משהו', 'מחפש', 'מחפשת', 'מחפשים', 'רוצה', 'צריך', 'צריכה', 'יפה', 'יפים', 'יפות', 'ישן', 'ישנה', 'חדש', 'חדשה',
  'גדול', 'גדולה', 'גדולים', 'קטן', 'קטנה', 'קטנים', 'בינוני', 'בינונית', 'עד', 'מעל', 'מתחת', 'שקל', 'שקלים', 'שח', 'זוג', 'סט', 'עבור', 'לבית', 'לסלון', 'לחדר',
  'כהה', 'בהיר', 'בהירה', 'בצבע', 'צבע', 'and', 'with', 'the', 'for',
])

/**
 * The words of a request worth looking for. Hebrew construct forms are reached
 * by a stem: "שידה" also finds "שידת מגירות", "כורסה" finds "כורסא". Colours
 * and numbers are left out (the colour has its own field, a price its own).
 */
export function keywords(what: string): string[] {
  return [...new Set(terms(what).map((t) => t.stem))]
}

/** Each meaningful word of a request with the stem it is looked for by (the word is what the seller sees). */
function terms(what: string): { word: string; stem: string }[] {
  const words = strip(what).split(/[^\p{L}]+/u).filter((w) => w.length >= 2 && !STOP.has(w) && !isColourWord(w))
  return words.map((w) => {
    // A leading ו or ה on a long word ("ושולחן", "השידה") is a prefix, not the word. Not מ/ל/ב: too many furniture words start with them (מגירה, מזנון, ברזל).
    const bare = w.length >= 5 && /^[וה]/.test(w) ? w.slice(1) : w
    return { word: bare, stem: bare.length >= 4 && /[הא]$/.test(bare) ? bare.slice(0, -1) : bare }
  })
}

// "עץ" and "זכוכית" name a colour family in the statistics, but in a request they are the material: keep them as words.
const MATERIAL_FAMILIES = new Set(['עץ טבעי', 'שקוף'])
function isColourWord(w: string): boolean {
  const c = mainColour(w)
  return !!c && COLOUR_NAMES.has(c) && !MATERIAL_FAMILIES.has(c)
}

/** "ירוקה", "Green", "ירוק זית" → "ירוק"; anything that is not a known colour → null. */
export function colourFamily(raw: string | null | undefined): string | null {
  const c = mainColour(raw)
  return c && COLOUR_NAMES.has(c) ? c : null
}
const COLOUR_NAMES = new Set(['שחור', 'לבן', 'אפור', 'חום', 'בז', 'עץ טבעי', 'צהוב', 'כתום', 'אדום', 'ורוד', 'סגול', 'כחול', 'תכלת', 'טורקיז', 'ירוק', 'זהב', 'כסף', 'נחושת', 'שקוף', 'צבעוני'])
/** The colour families offered on the form, in the same order as the stock statistics. */
export const COLOUR_CHOICES = [...COLOUR_NAMES]

const itemColours = (item: Pick<Item, 'colors'>) =>
  (item.colors ?? '')
    .split(/[,;/|\n]/)
    .map((c) => mainColour(c))
    .filter((c): c is string => !!c)

export type MatchItem = Pick<Item, 'id' | 'title' | 'description' | 'category' | 'material' | 'colors' | 'priceMinor' | 'status' | 'quantity'>

/** Why an item fits a request, in words the seller can check; null = it does not fit. */
export function matchReason(r: Pick<WantedRequest, 'what' | 'category' | 'colour' | 'maxPriceMinor'>, item: MatchItem): string[] | null {
  if (!(AVAILABLE as readonly string[]).includes(item.status) || item.quantity <= 0) return null
  const why: string[] = []
  if (r.category) {
    if (toItemCategory(item.category) !== r.category) return null
    why.push(r.category)
  } else {
    const hay = strip([item.title, item.description, item.category, item.material].filter(Boolean).join(' '))
    const hit = terms(r.what).find((t) => hay.includes(t.stem))
    if (!hit) return null
    why.push(`״${hit.word}״`)
  }
  if (r.colour) {
    if (!itemColours(item).includes(r.colour)) return null
    why.push(r.colour)
  }
  if (r.maxPriceMinor != null && item.priceMinor != null) {
    if (item.priceMinor > r.maxPriceMinor) return null
    why.push(`עד ${formatAgorot(r.maxPriceMinor, { whole: true })}`)
  }
  return why
}

export interface RequestMatches<I extends MatchItem = MatchItem> {
  request: WantedRequest
  /** Items on the floor that fit and were not offered or ruled out yet, newest first. */
  fresh: { item: I; why: string[] }[]
  sent: number
}

/**
 * Every live request with the items that fit it now. An item already sent or
 * dismissed for that request is left out, so "new matches" goes to zero once
 * the seller has dealt with them.
 */
export function matchAll<I extends MatchItem & { createdAt: string }>(requests: readonly WantedRequest[], items: readonly I[], offers: readonly WantedOffer[], now = Date.now()): RequestMatches<I>[] {
  const done = new Set(offers.map((o) => `${o.wantedId}:${o.itemId}`))
  const sentBy = new Map<string, number>()
  for (const o of offers) if (o.kind === 'sent') sentBy.set(o.wantedId, (sentBy.get(o.wantedId) ?? 0) + 1)
  const byNewest = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return requests
    .filter((r) => isLive(r, now))
    .map((request) => ({
      request,
      fresh: byNewest.flatMap((item) => {
        if (done.has(`${request.id}:${item.id}`)) return []
        const why = matchReason(request, item)
        return why ? [{ item, why }] : []
      }),
      sent: sentBy.get(request.id) ?? 0,
    }))
}

/** The live requests one item fits (the item page's "customers looking for this"). */
export function requestsFor(item: MatchItem, requests: readonly WantedRequest[], offers: readonly WantedOffer[], now = Date.now()) {
  const done = new Set(offers.filter((o) => o.itemId === item.id).map((o) => o.wantedId))
  return requests.flatMap((request) => {
    if (!isLive(request, now) || done.has(request.id)) return []
    const why = matchReason(request, item)
    return why ? [{ request, why }] : []
  })
}

export const firstName = (fullName: string) => fullName.trim().split(/\s+/)[0] ?? ''

/**
 * The message the seller sends. Brand voice: warm, no emoji, no exclamation
 * marks, and always a way to stop the messages. The seller can still edit it in
 * WhatsApp before sending.
 */
export function offerText(r: Pick<WantedRequest, 'what'>, contactName: string, item: Pick<Item, 'title' | 'sku' | 'priceMinor'>): string {
  const hi = firstName(contactName)
  const price = item.priceMinor ? `, במחיר ${formatAgorot(item.priceMinor, { whole: item.priceMinor % 100 === 0 })}` : ''
  return [
    `שלום${hi ? ` ${hi}` : ''}, כאן ג׳אסט א סקונד.`,
    `ביקשת שנעדכן כשיגיע ${r.what.trim()}. הגיע אצלנו ${item.title.trim()}${price} (מק״ט ${item.sku}).`,
    'אם זה מתאים, נשמח לשלוח עוד תמונות או לשמור אותו בשבילך ליום-יומיים.',
    'אם כבר לא צריך, אפשר לכתוב לנו ונוריד את הבקשה.',
  ].join('\n')
}

/** wa.me with the text filled in; null when the phone is not an Israeli mobile. */
export function offerLink(phone: string | null, text: string): string | null {
  const base = whatsappLink(phone)
  return base ? `${base}?text=${encodeURIComponent(text)}` : null
}

export const isMobile = (phone: string | null | undefined) => /^05\d{8}$/.test(normalizePhone(phone) ?? '')

export type WantedInput = { name: string; phone: string; what: string; category: ItemCategory | null; colour: string | null; maxPriceMinor: number | null; notes: string | null; days: WantedDays; consent: boolean }

/** The form's rules, in Hebrew. Returns the first problem, or null. */
export function checkWanted(i: WantedInput): string | null {
  if (!i.consent) return 'צריך את הסכמת הלקוח/ה שנפנה אליו/ה בוואטסאפ. בלי הסכמה לא שומרים בקשה.'
  if (i.name.trim().length < 2) return 'חסר שם.'
  if (!isMobile(i.phone)) return 'צריך מספר נייד ישראלי (05X), ההודעה נשלחת בוואטסאפ.'
  if (i.what.trim().length < 2) return 'מה הלקוח/ה מחפש/ת?'
  if (i.category && !(ITEM_CATEGORIES as readonly string[]).includes(i.category)) return 'קטגוריה לא מוכרת.'
  if (!i.category && keywords(i.what).length === 0) return 'כתבו מה מחפשים (למשל ״שידה״) או בחרו קטגוריה, כדי שנדע מה להתאים.'
  if (i.maxPriceMinor !== null && (!Number.isInteger(i.maxPriceMinor) || i.maxPriceMinor <= 0)) return 'מחיר מקסימלי לא תקין.'
  return null
}
