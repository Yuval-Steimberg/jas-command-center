/**
 * Who sees "סוכן העיצוב" on the portal and may be signed in to the design agent from it (yuval,
 * 2026-12-13: "make the design agent and his system web also and add it to the portal"; access:
 * Yael and Yuval). Decided on the server from the signed-in profile's email, never from the
 * browser, and checked again by /portal/design-agent/open before a sign-in ticket is made. The agent
 * can narrow it further with its own CC_PORTAL_USERS.
 */
export const DESIGN_AGENT_USERS: readonly string[] = ['steimbergyael@gmail.com', 'yuvalste13@gmail.com']

export function usesDesignAgent(email: string | null | undefined): boolean {
  const e = email?.trim().toLowerCase()
  return !!e && DESIGN_AGENT_USERS.includes(e)
}
