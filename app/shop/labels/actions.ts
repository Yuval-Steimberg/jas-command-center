'use server'

import { runAct, type ActionState } from '@/lib/ops/act'
import { getOpsStore } from '@/lib/ops'
import { getLabelPrintStore } from '@/lib/inventory/label-prints'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * "הדפסתי" on the labels page, or "already labelled" on the due list: record
 * that these items now carry a label with their CURRENT price (read here, on
 * the server, never taken from the browser).
 */
export async function recordLabelPrintsAction(rawIds: string[], why: 'printed' | 'already_labelled' = 'printed'): Promise<ActionState> {
  const ids = [...new Set((Array.isArray(rawIds) ? rawIds : []).map((x) => String(x).toLowerCase()).filter((x) => UUID.test(x)))].slice(0, 500)
  if (!ids.length) return { ok: false, message: 'לא נבחרו פריטים.' }
  const r = await runAct('inventory', ['inventory:operate'], 'inventory.label_printed', `${ids.length} items`, { count: ids.length, why, ids: ids.slice(0, 50) }, async (u) => {
    // Long in() lists are chunked: PostgREST takes them in the URL.
    const items = []
    for (let i = 0; i < ids.length; i += 150) items.push(...(await getOpsStore().listItems({ ids: ids.slice(i, i + 150) })))
    await getLabelPrintStore().record(items.map((i) => ({ itemId: i.id, priceMinor: i.priceMinor ?? null })), u.id)
    return { ok: true, message: `${items.length} labels recorded` }
  }, ['/shop/labels/due'])
  return r.ok ? { ok: true, message: why === 'printed' ? 'ההדפסה נרשמה.' : 'סומנו כמודפסים.' } : { ok: false, message: r.message }
}
