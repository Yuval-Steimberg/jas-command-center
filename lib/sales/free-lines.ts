/**
 * Things sold at the counter that have no code (yuval 2026-12-28: "we have lots of homeware without a makat").
 * Pure, tested.
 *
 * A line without a code is typed at checkout: what it is (optional), a category, units and a price. The sale
 * still sells ITEMS, so the shop's every rule keeps holding (the sale total, the analytics, a return, the
 * receipt): at the moment of sale each such line becomes an inventory item of its own (`freeItemFields`),
 * with an ordinary code that is never printed, and is sold in the same basket as everything else. A pickup
 * line is handed over at once: the customer takes it from the counter.
 */
import { FULFILMENTS, type Fulfilment, type SaleLineInput } from './model'
import { ITEM_CATEGORIES } from '@/lib/inventory/categories'
import type { NewItem } from '@/lib/ops/types'

export interface FreeLineInput {
  /** What it is, as typed; blank = the category's name. */
  title: string
  category: string | null
  quantity: number
  unitPriceMinor: number
  fulfilment: Fulfilment
  address?: string | null
  scheduledFor?: string | null
  timeWindow?: string | null
}

export const FREE_DEFAULT_CATEGORY = 'כלי בית'
export const FREE_TITLE_MAX = 120
export const FREE_QTY_MAX = 999
/** Kept on the item, so its page says where it came from. */
export const FREE_NOTE = 'נמכר בקופה בלי מק״ט'

export const freeTitle = (l: Pick<FreeLineInput, 'title' | 'category'>) => l.title.replace(/\s+/g, ' ').trim() || l.category || 'פריט בלי מק״ט'

/** A problem with a typed line, in Hebrew (the counter is in shop mode), or null. */
export function freeLineProblem(l: FreeLineInput): string | null {
  if (l.title.length > FREE_TITLE_MAX) return `שם הפריט ארוך מדי (עד ${FREE_TITLE_MAX} תווים).`
  if (l.category != null && !(ITEM_CATEGORIES as readonly string[]).includes(l.category)) return 'קטגוריה לא מוכרת.'
  if (!Number.isInteger(l.quantity) || l.quantity < 1 || l.quantity > FREE_QTY_MAX) return `כמות בין 1 ל-${FREE_QTY_MAX}.`
  if (!Number.isInteger(l.unitPriceMinor) || l.unitPriceMinor <= 0) return 'לפריט בלי מק״ט צריך מחיר.'
  if (!(FULFILMENTS as readonly string[]).includes(l.fulfilment)) return 'איסוף או משלוח.'
  return null
}

/** The inventory item a typed line becomes: in storage for the instant before the sale takes it. */
export function freeItemFields(l: FreeLineInput, createdBy: string): NewItem {
  return {
    title: freeTitle(l),
    category: l.category,
    kind: l.quantity > 1 ? 'batch' : 'unique',
    quantity: l.quantity,
    priceMinor: l.unitPriceMinor,
    priceApproved: true,
    status: 'in_storage',
    source: 'manual',
    websiteWanted: false,
    notes: FREE_NOTE,
    createdBy,
  }
}

/** The sale line for a typed line once its item exists. */
export function freeSaleLine(l: FreeLineInput, item: { id: string; version: number }): SaleLineInput {
  return {
    itemId: item.id, version: item.version, quantity: l.quantity, unitPriceMinor: l.unitPriceMinor, fulfilment: l.fulfilment,
    address: l.fulfilment === 'delivery' ? l.address ?? null : null,
    scheduledFor: l.fulfilment === 'delivery' ? l.scheduledFor ?? null : null,
    timeWindow: l.fulfilment === 'delivery' ? l.timeWindow ?? null : null,
  }
}
