import { describe, expect, it } from 'vitest'
import { createHash, createHmac } from 'node:crypto'
import { designAgentSignInUrl, designAgentTicket } from '@/lib/integrations/design-agent/sso'
import { DESIGN_AGENT_USERS, usesDesignAgent } from '@/lib/portal/design-agent-access'

// The design agent (whatssup-bot src/os/sso.js verifyTicket) checks exactly this: an HMAC-SHA256 of the
// base64url payload with sha256("jas-portal-sso|" + ADMIN_TOKEN), v 1, an email, a nonce, exp within 2 minutes.
describe('design agent sign-in ticket', () => {
  it('is signed with a key derived from the admin token and names the person', () => {
    const now = Date.UTC(2026, 11, 13, 12)
    const t = designAgentTicket('admin-token-xyz', { email: ' Yael@Example.com ', name: 'יעל' }, now)
    const [payload, sig] = t.split('.')
    const key = createHash('sha256').update('jas-portal-sso|admin-token-xyz').digest()
    expect(sig).toBe(createHmac('sha256', key).update(payload!).digest('base64url'))
    const body = JSON.parse(Buffer.from(payload!, 'base64url').toString())
    expect(body).toMatchObject({ v: 1, email: 'yael@example.com', name: 'יעל', exp: now + 60_000 })
    expect(body.nonce).toMatch(/^[0-9a-f-]{36}$/)
    expect(designAgentTicket('admin-token-xyz', { email: 'a@b.c' }, now)).not.toBe(designAgentTicket('admin-token-xyz', { email: 'a@b.c' }, now))
  })
  it('goes to /cc/sso on the agent', () => {
    expect(designAgentSignInUrl('https://agent.example/', 'a.b', 'system')).toBe('https://agent.example/cc/sso?t=a.b&to=system')
    expect(designAgentSignInUrl('https://agent.example', 'a.b', 'chat')).toBe('https://agent.example/cc/sso?t=a.b&to=chat')
  })
  it('is offered only to the listed people', () => {
    expect(DESIGN_AGENT_USERS).toEqual(['steimbergyael@gmail.com', 'yuvalste13@gmail.com'])
    expect(usesDesignAgent('SteimbergYael@gmail.com ')).toBe(true)
    expect(usesDesignAgent('someone@gmail.com')).toBe(false)
    expect(usesDesignAgent(null)).toBe(false)
  })
})
