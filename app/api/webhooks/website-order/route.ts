import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { env } from '@/lib/env'
import { syncWebsiteOrders } from '@/lib/sync/run'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

/**
 * The website calls this right after it marks an order paid (its grow-webhook), so the
 * sold piece leaves the shop's stock within seconds instead of at the next hourly sweep.
 * Outside sign-in (middleware matcher: api/webhooks). Locked by the key both sides already
 * share: `Authorization: Bearer $WEBSITE_COMMAND_CENTER_KEY` (the website's
 * COMMAND_CENTER_API_KEY). Not configured = 404.
 *
 * The body is ignored on purpose: the call only says "look now", and the orders are read
 * from the website with the same pull the sweep uses (idempotent by movement refs). So a
 * forged call can at most cause an extra read, never a sale.
 */
export async function POST(req: Request) {
  const key = env().website.commandKey
  if (!key || key.length < 32) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const a = Buffer.from(req.headers.get('authorization') ?? '')
  const b = Buffer.from(`Bearer ${key}`)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  try {
    const r = await syncWebsiteOrders()
    if (r.counts.sold || r.counts.conflicts) for (const p of ['/sales', '/shop', '/inventory']) revalidatePath(p, 'layout')
    return NextResponse.json({ state: r.state, counts: r.counts }, { status: r.state === 'error' ? 502 : 200 })
  } catch (e) {
    console.error('website-order webhook:', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'not synced' }, { status: 500 })
  }
}
