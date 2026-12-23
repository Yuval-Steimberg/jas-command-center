/**
 * Which items in the shop need a label (pure, tested): never printed, or
 * printed at a price that is no longer the asking price. Only items that are
 * physically on the floor (in storage or listed) and have a price count: a
 * label without a price is not something a customer can read.
 */
import type { Item } from '@/lib/ops/types'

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

export const ON_FLOOR = ['in_storage', 'listed'] as const

export function labelsDue(items: readonly Item[], prints: readonly LabelPrint[]): { never: DueLabel[]; price: DueLabel[] } {
  const last = new Map(prints.map((p) => [p.itemId, p]))
  const never: DueLabel[] = []
  const price: DueLabel[] = []
  for (const item of items) {
    if (!(ON_FLOOR as readonly string[]).includes(item.status)) continue
    if (!item.priceMinor || item.priceMinor <= 0) continue
    const p = last.get(item.id)
    if (!p) never.push({ item, reason: { kind: 'never' } })
    else if (p.priceMinor !== item.priceMinor) price.push({ item, reason: { kind: 'price', printedMinor: p.priceMinor, printedAt: p.printedAt } })
  }
  // In code order, the order a person walks the shelves with the printed sheet.
  const bySku = (a: DueLabel, b: DueLabel) => a.item.sku.localeCompare(b.item.sku)
  return { never: never.sort(bySku), price: price.sort(bySku) }
}
