/**
 * Who gets what of the design agent from the portal. Decided on the server from the signed-in
 * profile's email, never from the browser, and checked again by /portal/design-agent/open before a
 * sign-in ticket is made; the agent checks the ticket again (whatssup-bot src/os/sso.js).
 *
 * - The whole team (yuval, 2026-12-29: "open access to the team"): the design chat. Their own chat,
 *   design requests only: no manager, no control center, no brand change, nobody else's chat.
 * - The owners, Yael and Yuval (2026-12-13): the whole agent, as on Telegram, and its control center.
 *
 * WhatsApp/Telegram stay limited to the owners' numbers; that list lives in the agent, not here.
 */
export const DESIGN_AGENT_OWNERS: readonly string[] = ['steimbergyael@gmail.com', 'yuvalste13@gmail.com']

export type DesignAgentLevel = 'owner' | 'staff'

const norm = (email: string | null | undefined) => email?.trim().toLowerCase() ?? ''

/** Every signed-in staff member may open the design chat. */
export function usesDesignAgent(email: string | null | undefined): boolean {
  return /^[^\s@]+@[^\s@]+$/.test(norm(email))
}

/** "owner" = the whole agent and its control center; "staff" = the design chat only. */
export function designAgentLevel(email: string | null | undefined): DesignAgentLevel {
  return DESIGN_AGENT_OWNERS.includes(norm(email)) ? 'owner' : 'staff'
}
