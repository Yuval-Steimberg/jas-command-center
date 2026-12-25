import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { getWeeklyReadStore } from '@/lib/weekly/reads'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * A weekly summary was opened (sent by the page itself once it is on screen,
 * so a link prefetch never counts). Recorded for readers only: whoever writes
 * summaries is the one who sees this list. Only a published summary counts
 * (checked in SQL). Never fails loudly: the page is already open.
 */
export async function POST(req: Request) {
  const s = await getSession()
  if (!s || !can(s.user.role, 'weekly:read', s.overrides) || can(s.user.role, 'weekly:write', s.overrides)) return new NextResponse(null, { status: 204 })
  const id = (await req.text().catch(() => '')).trim()
  if (!UUID.test(id)) return new NextResponse(null, { status: 204 })
  try {
    await getWeeklyReadStore().record(id, s.user.id)
  } catch (e) {
    console.warn('weekly open not recorded', e instanceof Error ? e.message : e)
  }
  return new NextResponse(null, { status: 204 })
}
