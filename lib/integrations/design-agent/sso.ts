import 'server-only'
import { createHash, createHmac, randomUUID } from 'node:crypto'
import type { DesignAgentLevel } from '@/lib/portal/design-agent-access'

/**
 * A one-minute, single-use sign-in ticket for the design agent's web pages (whatssup-bot
 * src/os/sso.js verifies it at /cc/sso). Signed with a key derived from the agent's ADMIN_TOKEN,
 * which this deployment already holds as DESIGN_AGENT_ADMIN_TOKEN, so no new secret is shared.
 * The ticket names the person (their email) and their level (design-agent-access.ts): the agent gives
 * them a web chat of their own, and the whole agent only to an "owner". v 2 carries the level; an
 * agent that knows only v 1 refuses it, so nobody is let in as an owner by an older agent.
 */
export function designAgentTicket(
  adminToken: string,
  person: { email: string; name?: string | null },
  level: DesignAgentLevel,
  now = Date.now(),
): string {
  const payload = Buffer.from(
    JSON.stringify({ v: 2, email: person.email.trim().toLowerCase(), name: person.name ?? '', exp: now + 60_000, nonce: randomUUID(), level }),
  ).toString('base64url')
  const key = createHash('sha256').update(`jas-portal-sso|${adminToken}`).digest()
  return `${payload}.${createHmac('sha256', key).update(payload).digest('base64url')}`
}

export type DesignAgentPage = 'chat' | 'system'

export function designAgentSignInUrl(base: string, ticket: string, to: DesignAgentPage): string {
  const u = new URL('cc/sso', base.endsWith('/') ? base : `${base}/`)
  u.searchParams.set('t', ticket)
  u.searchParams.set('to', to)
  return u.toString()
}
