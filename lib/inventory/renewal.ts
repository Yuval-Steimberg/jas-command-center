import type { Condition, RenewalLevel } from '@/lib/ops/types'
import { RENEWAL_LEVELS } from '@/lib/ops/types'

/** The shop's renewal scale (רמת חידוש), labelled the way the shop says it. */
export const RENEWAL_LABEL_HE: Record<RenewalLevel, string> = { 0: 'גראז׳', 1: 'As is', 2: 'שיפוץ קל', 3: 'חידוש משמעותי', 4: 'קומבינציה' }
export const RENEWAL_LABEL: Record<RenewalLevel, string> = { 0: 'Garage', 1: 'As is', 2: 'Light refurbishment', 3: 'Major refurbishment', 4: 'Combination' }

export function isRenewalLevel(v: unknown): v is RenewalLevel {
  return typeof v === 'number' && (RENEWAL_LEVELS as readonly number[]).includes(v)
}

/** "2" → 2; anything else (blank, "x", "7") → null. */
export function parseRenewalLevel(raw: unknown): RenewalLevel | null {
  const s = String(raw ?? '').trim()
  if (!/^\d$/.test(s)) return null
  const n = Number(s)
  return isRenewalLevel(n) ? n : null
}

/**
 * The item's `condition` follows its renewal level, because the website's
 * condition and the reports still read `condition`. A garage piece is sold
 * as found (website "fair"), a major refurbishment is as good as new
 * (website "excellent"), everything else is "good".
 */
export const CONDITION_OF_RENEWAL: Record<RenewalLevel, Condition> = { 0: 'needs_repair', 1: 'good', 2: 'good', 3: 'as_new', 4: 'good' }

export function renewalLabel(level: RenewalLevel | null | undefined, lang: 'he' | 'en'): string | null {
  if (level == null || !isRenewalLevel(level)) return null
  return `${level} · ${(lang === 'he' ? RENEWAL_LABEL_HE : RENEWAL_LABEL)[level]}`
}

/** A renewal filter value: a level, or `none` for items whose level was never set. */
export type RenewalFilter = RenewalLevel | 'none'
export const RENEWAL_FILTERS: readonly RenewalFilter[] = [...RENEWAL_LEVELS, 'none']

/**
 * The renewal filter from the address: `?renewal=1,2`, `?renewal=1&renewal=2`
 * (a GET form's checkboxes) or both. Unknown values are dropped, duplicates
 * removed, kept in scale order (0→4, then "not set"). Empty = no filter.
 */
export function parseRenewalFilter(raw: string | readonly string[] | null | undefined): RenewalFilter[] {
  const parts = (Array.isArray(raw) ? raw : [raw ?? '']).flatMap((s) => String(s).split(',')).map((s) => s.trim())
  return RENEWAL_FILTERS.filter((f) => parts.includes(String(f)))
}

/** The address form of a filter ("" when empty), the inverse of parseRenewalFilter. */
export function renewalFilterParam(levels: readonly RenewalFilter[]): string {
  return RENEWAL_FILTERS.filter((f) => levels.includes(f)).join(',')
}

/** Whether an item's level passes the filter (an empty filter passes everything). */
export function matchesRenewal(level: RenewalLevel | null | undefined, filter: readonly RenewalFilter[] | undefined): boolean {
  if (!filter?.length) return true
  return isRenewalLevel(level) ? filter.includes(level) : filter.includes('none')
}
