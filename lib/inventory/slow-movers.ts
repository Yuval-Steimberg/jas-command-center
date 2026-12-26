/**
 * "Not selling" (pure, tested): the items on the shop floor that have waited
 * longest, oldest first, and the price drops offered on each.
 *
 * Time on the floor = days since the item was taken in (`createdAt`). Items
 * imported from jas-inventory kept their original intake dates (2026-09-13
 * onwards), so they are not all "new since 24 October"; anything older than
 * jas-inventory itself shows its jas-inventory date, so for those the figure
 * is "at least". An item still at the workshop is not on sale yet and is left
 * out, and so is anything reserved, sold or gone.
 */
import type { Item } from '@/lib/ops/types'
import { AVAILABLE } from './model'
import { inWorkshop } from './catalog'
import { AGING_DAYS } from '@/lib/ops/summary'

const DAY = 86_400_000

/** The list's thresholds; 60 is the console's "aging" figure (AGING_DAYS), so the two agree. */
export const SLOW_DAYS = [30, AGING_DAYS, 90] as const
export type SlowDays = (typeof SLOW_DAYS)[number]
export const DEFAULT_SLOW_DAYS: SlowDays = AGING_DAYS
export const isSlowDays = (v: unknown): v is SlowDays => SLOW_DAYS.some((d) => String(d) === String(v))

export interface SlowItem {
  item: Item
  /** Whole days since intake. */
  days: number
  /** Offered drops (agorot), largest new price first; empty without a price. */
  drops: PriceDrop[]
}
export interface PriceDrop {
  percent: number
  toMinor: number
}

export function daysOnFloor(item: Pick<Item, 'createdAt'>, now: number): number {
  const t = Date.parse(item.createdAt)
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / DAY)) : 0
}

export function slowMovers(items: readonly Item[], locations: readonly { id: string; name: string }[], opts: { minDays: number; now: number }): SlowItem[] {
  return items
    .filter((i) => AVAILABLE.includes(i.status) && i.quantity > 0 && !inWorkshop(i, locations))
    .map((item) => ({ item, days: daysOnFloor(item, opts.now), drops: priceDrops(item.priceMinor) }))
    .filter((r) => r.days >= opts.minDays)
    .sort((a, b) => b.days - a.days || a.item.sku.localeCompare(b.item.sku))
}

export const DROP_PERCENTS = [10, 20, 30] as const

/**
 * Round a lowered price DOWN to a price a person would write on a tag:
 * ₪5 steps under ₪200, ₪10 up to ₪1,000, ₪50 above. Never up, so a "10% off"
 * is never less than 10% off.
 */
export function tagPrice(minor: number): number {
  const shekels = minor / 100
  const step = shekels >= 1000 ? 50 : shekels >= 200 ? 10 : 5
  return Math.floor(shekels / step) * step * 100
}

/** The drops offered for one asking price: distinct, lower than now, above zero. */
export function priceDrops(priceMinor: number | null | undefined): PriceDrop[] {
  if (!priceMinor || priceMinor <= 0) return []
  const out: PriceDrop[] = []
  for (const percent of DROP_PERCENTS) {
    const toMinor = tagPrice(Math.floor((priceMinor * (100 - percent)) / 100))
    if (toMinor > 0 && toMinor < priceMinor && !out.some((d) => d.toMinor === toMinor)) out.push({ percent, toMinor })
  }
  return out
}

/** Is `toMinor` a real drop from `fromMinor`? The server's rule (it accepts any lower price, not only the offered ones). */
export function isPriceDrop(fromMinor: number | null | undefined, toMinor: number): boolean {
  return !!fromMinor && fromMinor > 0 && Number.isInteger(toMinor) && toMinor > 0 && toMinor < fromMinor
}
