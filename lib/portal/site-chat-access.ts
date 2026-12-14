import type { Role } from '@/lib/auth/rbac'

/**
 * Who may change the website's texts in a chat from the portal (yuval,
 * 2026-12-14: "the actions from the website's admin, for the owner"). The
 * ROLE decides, on the server, on the page and again in every action; Yael
 * and Yuval have it once each holds the owner role. The console's
 * /website/content stays for anyone with website:write.
 */
export function usesSiteChat(role: Role | string | null | undefined): boolean {
  return role === 'owner'
}
