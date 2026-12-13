import type { Role } from '@/lib/auth/rbac'

/**
 * Who sees "מה מחכה לי היום" and "דורש תשומת לב" on the portal home (owner,
 * 2026-12-13: "all of this should be only for the owner"; it replaces the
 * earlier list of two email addresses). The ROLE decides, on the server,
 * from the signed-in profile; everyone else gets neither section and nothing
 * behind them is read. Yael and Yuval see them once each has the owner role.
 */
export function seesOwnerPanels(role: Role | string | null | undefined): boolean {
  return role === 'owner'
}
