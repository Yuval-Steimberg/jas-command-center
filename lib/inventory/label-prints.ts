import 'server-only'
import { authMode } from '@/lib/auth/mode'
import { supabaseAdmin } from '@/lib/supabase'
import { OpsSetupError } from '@/lib/ops/store'
import { fail, PAGE } from '@/lib/ops/supabase'
import type { LabelPrint } from './label-due'

/**
 * When each item's label was last printed and at what price (migration 0021).
 * One row per item, overwritten by the next print. Before 0021 runs, reads and
 * writes throw OpsSetupError, which the page shows as "run 0021".
 */
export interface LabelPrintStore {
  list(): Promise<LabelPrint[]>
  record(rows: { itemId: string; priceMinor: number | null }[], by: string | null): Promise<void>
}

const setup = () => new OpsSetupError('0021_label_prints.sql', 'The label print history')
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function memoryLabelPrintStore(rows: Map<string, LabelPrint>, now = () => new Date().toISOString()): LabelPrintStore {
  return {
    async list() {
      return [...rows.values()]
    },
    async record(list) {
      for (const r of list) rows.set(r.itemId, { itemId: r.itemId, priceMinor: r.priceMinor, printedAt: now() })
    },
  }
}

const g = globalThis as unknown as { __ccLabelPrints?: Map<string, LabelPrint> }

export function getLabelPrintStore(): LabelPrintStore {
  if (authMode().kind !== 'supabase') return memoryLabelPrintStore((g.__ccLabelPrints ??= new Map()))
  const db = supabaseAdmin()
  return {
    async list() {
      const out: LabelPrint[] = []
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await db.from('cc_label_prints').select('item_id, price_minor, printed_at').order('item_id').range(from, from + PAGE - 1)
        if (error) fail(error, setup)
        const page = (data ?? []) as { item_id: string; price_minor: number | null; printed_at: string }[]
        for (const r of page) out.push({ itemId: r.item_id, priceMinor: r.price_minor == null ? null : Number(r.price_minor), printedAt: r.printed_at })
        if (page.length < PAGE) break
      }
      return out
    },
    async record(list, by) {
      if (!list.length) return
      const printed_at = new Date().toISOString()
      const printed_by = by && UUID.test(by) ? by : null
      for (let i = 0; i < list.length; i += 150) {
        const chunk = list.slice(i, i + 150).map((r) => ({ item_id: r.itemId, price_minor: r.priceMinor, printed_at, printed_by }))
        const { error } = await db.from('cc_label_prints').upsert(chunk, { onConflict: 'item_id' })
        if (error) fail(error, setup)
      }
    },
  }
}
