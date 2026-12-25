import 'server-only'
import { waitUntil } from '@vercel/functions'
import { requirePermission, type CurrentUser } from '@/lib/auth/session'
import { audit } from '@/lib/audit/audit'
import { errText } from '@/lib/ops/act'
import { autoPublishDue, publishIfReady } from '@/lib/inventory/service'

/**
 * The automatic website step of a new or returned item, after the response (`waitUntil`; locally the promise
 * simply runs on). The person is resolved now, while the request still has its cookies. Audited
 * like `autoPublishAfter`, only when it really publishes, but never through `runAct`: refreshing
 * pages (`revalidatePath`) is not possible once the response has gone. A listing that loses a
 * race (the item was sold meanwhile) is refused by the version check in listOnWebsite, which
 * removes its draft; the hourly step retries anything left waiting.
 */
export async function publishInBackground(id: string) {
  let u: CurrentUser
  try {
    u = await requirePermission('inventory:write')
  } catch {
    return
  }
  const job = (async () => {
    const due = await autoPublishDue(id).catch(() => false)
    if (!due) return
    try {
      await audit(u, { action: 'inventory.website_auto', product: 'inventory', target: `item:${id}`, outcome: 'requested', detail: { background: true } })
    } catch {
      return // no audit row = no publish; the hourly step will do it
    }
    let outcome: { ok: boolean; message: string; warning?: string }
    try {
      const p = await publishIfReady(id, { email: u.email, name: u.name })
      outcome = p.state === 'failed' ? { ok: false, message: p.message } : { ok: true, message: p.message, warning: p.state === 'listed' ? p.warning : undefined }
    } catch (e) {
      outcome = { ok: false, message: `Not changed: ${errText(e)}` }
    }
    await audit(u, { action: 'inventory.website_auto', product: 'inventory', target: `item:${id}`, outcome: outcome.ok ? 'succeeded' : 'failed', detail: { background: true, message: outcome.message, ...(outcome.warning ? { warning: outcome.warning } : {}) } }).catch(() => {})
  })()
  waitUntil(job)
}
