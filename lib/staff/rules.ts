import type { Role } from '@/lib/auth/rbac'

/**
 * Staff changes the command center refuses, stated once and pure so they are
 * tested without a database. Every one of them is a way to lock the business
 * out of its own console, or to let someone raise their own access.
 */
export interface StaffMember {
  id: string
  email: string
  name: string
  role: Role | null
  active: boolean
}

export type StaffChange =
  | { kind: 'role'; targetId: string; role: Role }
  | { kind: 'active'; targetId: string; active: boolean }
  | { kind: 'delete'; targetId: string }

export function refuseStaffChange(actor: { id: string; role: Role }, staff: readonly StaffMember[], change: StaffChange): string | null {
  const target = staff.find((s) => s.id === change.targetId)
  if (!target) return 'That person is not on the staff list.'
  if (target.id === actor.id) return change.kind === 'delete' ? 'You cannot delete yourself. Ask another owner.' : 'You cannot change your own role or access. Ask another owner.'
  // Only an owner may make, or unmake, an owner.
  if (actor.role !== 'owner' && (target.role === 'owner' || (change.kind === 'role' && change.role === 'owner'))) return 'Only an owner can grant or remove the owner role.'
  const activeOwners = staff.filter((s) => s.active && s.role === 'owner')
  const removesOwner = target.role === 'owner' && target.active && ((change.kind === 'role' && change.role !== 'owner') || (change.kind === 'active' && !change.active) || change.kind === 'delete')
  if (removesOwner && activeOwners.length <= 1) return 'This is the last active owner. Make someone else owner first.'
  return null
}

export function refuseInvite(actor: { role: Role }, staff: readonly StaffMember[], email: string, role: Role): string | null {
  if (actor.role !== 'owner' && role === 'owner') return 'Only an owner can invite another owner.'
  if (staff.some((s) => s.email.toLowerCase() === email.toLowerCase())) return 'That email is already on the staff list. Change their role or reactivate them instead.'
  return null
}

/**
 * Sending someone a fresh invitation / set-password link: for a person whose
 * invitation expired or went to the wrong address, or who forgot their password.
 * Never for yourself (that is the sign-in page's job), never for a deactivated
 * person, and an owner's link only from an owner.
 */
export function refuseResend(actor: { id: string; role: Role }, staff: readonly StaffMember[], targetId: string): string | null {
  const target = staff.find((s) => s.id === targetId)
  if (!target) return 'That person is not on the staff list.'
  if (target.id === actor.id) return 'You cannot send a link to yourself from here.'
  if (!target.active) return 'Reactivate them first.'
  if (actor.role !== 'owner' && target.role === 'owner') return 'Only an owner can send an owner a sign-in link.'
  return null
}

/**
 * "Forgot password" on the sign-in page: who a reset email may go to. Only an
 * ACTIVE person on the staff list (the auth project may hold other accounts,
 * and a deactivated person must not get back in by resetting). The page shows
 * the same sentence whatever this returns (a person with no role cannot sign in either, so gets nothing), so it never tells a stranger
 * whether an address is on the staff.
 */
export function resetTarget(staff: readonly StaffMember[], email: string): StaffMember | null {
  const e = email.trim().toLowerCase()
  if (!e) return null
  return staff.find((s) => s.active && s.role !== null && s.email.trim().toLowerCase() === e) ?? null
}

/**
 * The same refusals in Hebrew, for the portal's צוות והרשאות. Keyed by the
 * English sentence so the rules above stay the one place that decides;
 * tests/unit/staff-rules.test.ts triggers every refusal and checks it has a
 * translation here.
 */
const REFUSAL_HE: Record<string, string> = {
  'That person is not on the staff list.': 'האדם הזה לא ברשימת הצוות.',
  'You cannot delete yourself. Ask another owner.': 'אי אפשר למחוק את עצמך. צריך לבקש מבעלים אחר.',
  'You cannot change your own role or access. Ask another owner.': 'אי אפשר לשנות את התפקיד או הגישה של עצמך. צריך לבקש מבעלים אחר.',
  'Only an owner can grant or remove the owner role.': 'רק בעלים יכול לתת או להוריד תפקיד בעלים.',
  'This is the last active owner. Make someone else owner first.': 'זה הבעלים הפעיל האחרון. קודם צריך למנות מישהו אחר לבעלים.',
  'Only an owner can invite another owner.': 'רק בעלים יכול להזמין בעלים נוסף.',
  'That email is already on the staff list. Change their role or reactivate them instead.': 'המייל הזה כבר ברשימת הצוות. אפשר לשנות לו תפקיד או להחזיר את הגישה.',
  'You cannot send a link to yourself from here.': 'אי אפשר לשלוח קישור לעצמך מכאן. בדף הכניסה יש "שכחתי סיסמה".',
  'Reactivate them first.': 'קודם צריך להחזיר לו את הגישה.',
  'Only an owner can send an owner a sign-in link.': 'רק בעלים יכול לשלוח קישור כניסה לבעלים.',
}

export function refusalHe(message: string): string {
  return REFUSAL_HE[message] ?? message
}

export const hasRefusalHe = (message: string) => message in REFUSAL_HE
