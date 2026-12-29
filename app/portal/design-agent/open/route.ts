import { NextResponse, type NextRequest } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { env } from '@/lib/env'
import { audit } from '@/lib/audit/audit'
import { designAgentLevel, usesDesignAgent } from '@/lib/portal/design-agent-access'
import { designAgentSignInUrl, designAgentTicket, type DesignAgentPage } from '@/lib/integrations/design-agent/sso'

export const dynamic = 'force-dynamic'

/**
 * "סוכן העיצוב" → the design agent's own web pages, signed in as this person. Checked here, on the
 * server: a signed-in session, the agent configured, and the control center ("system") for the owners
 * only. Then a one-minute single-use ticket naming the level and a redirect; the agent verifies it
 * again and gives a staff member the design chat only. Audited as the person.
 */
export async function GET(req: NextRequest) {
  const to: DesignAgentPage = req.nextUrl.searchParams.get('to') === 'system' ? 'system' : 'chat'
  const back = (why: string) => NextResponse.redirect(new URL(`/portal/design-agent?problem=${why}`, req.url), 303)
  const s = await getSession()
  if (!s) return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent('/portal/design-agent')}`, req.url), 303)
  const level = designAgentLevel(s.user.email)
  if (!usesDesignAgent(s.user.email) || (to === 'system' && level !== 'owner')) {
    await audit(s.user, { action: 'design_agent.sign_in', product: 'design_agent', target: to, outcome: 'denied', detail: {} })
    return back('not_allowed')
  }
  const { url, adminToken } = env().designAgent
  if (!url || !adminToken) return back('not_configured')
  await audit(s.user, { action: 'design_agent.sign_in', product: 'design_agent', target: to, outcome: 'succeeded', detail: { level } })
  const res = NextResponse.redirect(designAgentSignInUrl(url, designAgentTicket(adminToken, s.user, level), to), 303)
  res.headers.set('Cache-Control', 'no-store')
  res.headers.set('Referrer-Policy', 'no-referrer')
  return res
}
