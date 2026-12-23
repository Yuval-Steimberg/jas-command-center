/**
 * Stock count by scanning (pure, tested). The shop walks the floor scanning
 * every label; the count compares what was scanned with what the command
 * center says is there. It never changes an item: a missing or misplaced
 * item is a link to open and fix by hand.
 */
import { matchScan } from './scan-code'

export interface CountItem {
  id: string
  sku: string
  previousSku: string | null
  title: string
  status: string
  locationId: string | null
}

/** On the floor = expected to be found by a count. */
export const COUNTED_STATUSES = ['in_storage', 'listed', 'reserved'] as const

export const expectedIn = (items: readonly CountItem[], locationId: string | null) =>
  items.filter((i) => (COUNTED_STATUSES as readonly string[]).includes(i.status) && (locationId == null || i.locationId === locationId))

export type ScanOutcome =
  | { kind: 'found'; item: CountItem }
  | { kind: 'again'; item: CountItem }
  | { kind: 'elsewhere'; item: CountItem }
  | { kind: 'not_on_floor'; item: CountItem }
  | { kind: 'unknown'; code: string }

/** What one scan means, given what was scanned before. */
export function classifyCountScan(raw: string, all: readonly CountItem[], expectedIds: ReadonlySet<string>, scanned: readonly string[]): ScanOutcome {
  const item = matchScan(raw, all)
  if (!item) return { kind: 'unknown', code: raw.trim().slice(0, 60) }
  if (scanned.includes(item.id)) return { kind: 'again', item }
  if (expectedIds.has(item.id)) return { kind: 'found', item }
  return (COUNTED_STATUSES as readonly string[]).includes(item.status) ? { kind: 'elsewhere', item } : { kind: 'not_on_floor', item }
}

export interface CountResult {
  found: CountItem[]
  missing: CountItem[]
  /** Scanned here, but the record says another place. */
  elsewhere: CountItem[]
  /** Scanned, but the record says sold / delivered / donated…: a label on something that should be gone. */
  notOnFloor: CountItem[]
}

export function countResult(all: readonly CountItem[], locationId: string | null, scanned: readonly string[]): CountResult {
  const byId = new Map(all.map((i) => [i.id, i]))
  const expected = expectedIn(all, locationId)
  const expectedIds = new Set(expected.map((i) => i.id))
  const seen = new Set(scanned)
  const r: CountResult = { found: [], missing: [], elsewhere: [], notOnFloor: [] }
  for (const i of expected) (seen.has(i.id) ? r.found : r.missing).push(i)
  for (const id of seen) {
    const i = byId.get(id)
    if (!i || expectedIds.has(id)) continue
    ;((COUNTED_STATUSES as readonly string[]).includes(i.status) ? r.elsewhere : r.notOnFloor).push(i)
  }
  const bySku = (a: CountItem, b: CountItem) => a.sku.localeCompare(b.sku)
  for (const k of Object.keys(r) as (keyof CountResult)[]) r[k].sort(bySku)
  return r
}
