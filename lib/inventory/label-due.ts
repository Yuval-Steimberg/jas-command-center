/**
 * Which items in the shop need a label (pure, tested): never printed, or
 * printed at a price that is no longer the asking price. Only items in stock
 * count, by the SAME definition as the shop home's "in stock" (`AVAILABLE`, units
 * from `quantity`), and only items with a price are due: a label without a price
 * is not something a customer can read.
 *
 * `labelCoverage` splits that whole stock into four groups that always add up to
 * it (yuval, 2026-12-26: "labelled + not labelled must equal the stock"):
 * a label with the current price / an old price / never printed / no price yet.
 */
import type { Item } from '@/lib/ops/types'
import { AVAILABLE } from './model'

export interface LabelPrint {
  itemId: string
  priceMinor: number | null
  printedAt: string
}

export type DueReason = { kind: 'never' } | { kind: 'price'; printedMinor: number | null; printedAt: string }
export interface DueLabel {
  item: Item
  reason: DueReason
}

/** The statuses read for labels: the shop's "in stock" (`AVAILABLE`). */
export const ON_FLOOR = AVAILABLE

/** In stock exactly as the shop home counts it: an AVAILABLE item with at least one unit. */
export const inStock = (item: Item): boolean => AVAILABLE.includes(item.status) && (item.quantity ?? 0) > 0

export function labelsDue(items: readonly Item[], prints: readonly LabelPrint[]): { never: DueLabel[]; price: DueLabel[] } {
  const last = new Map(prints.map((p) => [p.itemId, p]))
  const never: DueLabel[] = []
  const price: DueLabel[] = []
  for (const item of items) {
    if (!inStock(item)) continue
    if (!item.priceMinor || item.priceMinor <= 0) continue
    const p = last.get(item.id)
    if (!p) never.push({ item, reason: { kind: 'never' } })
    else if (p.priceMinor !== item.priceMinor) price.push({ item, reason: { kind: 'price', printedMinor: p.priceMinor, printedAt: p.printedAt } })
  }
  // In code order, the order a person walks the shelves with the printed sheet.
  const bySku = (a: DueLabel, b: DueLabel) => a.item.sku.localeCompare(b.item.sku)
  return { never: never.sort(bySku), price: price.sort(bySku) }
}

export interface CoverageGroup {
  items: number
  units: number
}
export interface LabelCoverage {
  /** Everything in stock: the shop home's number is `total.units`. */
  total: CoverageGroup
  current: CoverageGroup
  price: CoverageGroup
  never: CoverageGroup
  noPrice: CoverageGroup
}

export function labelCoverage(items: readonly Item[], prints: readonly LabelPrint[]): LabelCoverage {
  const last = new Map(prints.map((p) => [p.itemId, p]))
  const g = (): CoverageGroup => ({ items: 0, units: 0 })
  const c: LabelCoverage = { total: g(), current: g(), price: g(), never: g(), noPrice: g() }
  for (const item of items) {
    if (!inStock(item)) continue
    const p = last.get(item.id)
    const into = !item.priceMinor || item.priceMinor <= 0 ? c.noPrice : !p ? c.never : p.priceMinor !== item.priceMinor ? c.price : c.current
    for (const x of [c.total, into]) {
      x.items += 1
      x.units += item.quantity
    }
  }
  return c
}

/** A price that looks like a placeholder or a test (₪1 or less): flagged before printing, never changed here. */
export const PLACEHOLDER_PRICE_MINOR = 100
export const placeholderPrice = (item: Pick<Item, 'priceMinor'>): boolean => item.priceMinor != null && item.priceMinor > 0 && item.priceMinor <= PLACEHOLDER_PRICE_MINOR

/** Items about to be printed that should be looked at first: a ₪1-style price, or no longer in stock (sold, delivered…). */
export function labelWarnings(items: readonly Item[]): { placeholder: Item[]; notInStock: Item[] } {
  return { placeholder: items.filter((i) => inStock(i) && placeholderPrice(i)), notInStock: items.filter((i) => !inStock(i)) }
}
