import 'server-only'
import { audit } from '@/lib/audit/audit'
import { env } from '@/lib/env'
import type { CurrentUser } from '@/lib/auth/session'
import type { Role } from '@/lib/auth/rbac'
import { refuseInvite, refuseResend, refuseStaffChange, type StaffMember } from './rules'
import { deleteStaff, invite, listStaff, resendAccess, setActive, setRole } from './store'
import { setLocationAdmin } from '@/lib/schedule/store'

/**
 * Every staff change, once: the rules, the audit (requested, then the
 * outcome) and the store call. Both screens call these — the console's
 * Settings → Staff (English) and the portal's צוות והרשאות (Hebrew) — and
 * only word the result, so the two can never disagree on what is allowed.
 * The caller has already checked `users:manage` and that Supabase Auth is on.
 */
export type StaffOutcome<T = undefined> =
  | { ok: true; target: StaffMember | null; value?: T }
  | { ok: false; refused: string; target?: StaffMember }
  | { ok: false; failed: string; target?: StaffMember }

const fail = (e: unknown) => (e instanceof Error ? e.message : String(e))
const setPasswordUrl = () => `${env().cc.appUrl}/login/set-password`

export async function inviteOp(user: CurrentUser, email: string, name: string, role: Role): Promise<StaffOutcome> {
  const refused = refuseInvite(user, await listStaff(), email, role)
  if (refused) return { ok: false, refused }
  const detail = { email, role }
  await audit(user, { action: 'staff.invite', product: null, target: email, outcome: 'requested', detail })
  try {
    await invite(email, name, role, user.id, setPasswordUrl())
    await audit(user, { action: 'staff.invite', product: null, target: email, outcome: 'succeeded', detail })
    return { ok: true, target: null }
  } catch (e) {
    await audit(user, { action: 'staff.invite', product: null, target: email, outcome: 'failed', detail: { ...detail, error: fail(e) } })
    return { ok: false, failed: fail(e) }
  }
}

export async function setRoleOp(user: CurrentUser, id: string, role: Role): Promise<StaffOutcome<'unchanged'>> {
  const staff = await listStaff()
  const refused = refuseStaffChange(user, staff, { kind: 'role', targetId: id, role })
  if (refused) return { ok: false, refused }
  const target = staff.find((s) => s.id === id)!
  if (target.role === role) return { ok: true, target, value: 'unchanged' }
  const detail = { email: target.email, from: target.role, to: role }
  await audit(user, { action: 'staff.role', product: null, target: `profile:${id}`, outcome: 'requested', detail })
  try {
    await setRole(id, role, user.id)
    await audit(user, { action: 'staff.role', product: null, target: `profile:${id}`, outcome: 'succeeded', detail })
    return { ok: true, target }
  } catch (e) {
    await audit(user, { action: 'staff.role', product: null, target: `profile:${id}`, outcome: 'failed', detail: { ...detail, error: fail(e) } })
    return { ok: false, failed: fail(e), target }
  }
}

export async function setActiveOp(user: CurrentUser, id: string, active: boolean): Promise<StaffOutcome> {
  const staff = await listStaff()
  const refused = refuseStaffChange(user, staff, { kind: 'active', targetId: id, active })
  if (refused) return { ok: false, refused }
  const target = staff.find((s) => s.id === id)!
  const action = active ? 'staff.reactivate' : 'staff.deactivate'
  await audit(user, { action, product: null, target: `profile:${id}`, outcome: 'requested', detail: { email: target.email } })
  try {
    await setActive(id, active)
    await audit(user, { action, product: null, target: `profile:${id}`, outcome: 'succeeded', detail: { email: target.email } })
    return { ok: true, target }
  } catch (e) {
    await audit(user, { action, product: null, target: `profile:${id}`, outcome: 'failed', detail: { email: target.email, error: fail(e) } })
    return { ok: false, failed: fail(e), target }
  }
}

export async function resendOp(user: CurrentUser, id: string): Promise<StaffOutcome<'invite' | 'reset'>> {
  const staff = await listStaff()
  const refused = refuseResend(user, staff, id)
  if (refused) return { ok: false, refused }
  const target = staff.find((s) => s.id === id)!
  await audit(user, { action: 'staff.resend_link', product: null, target: `profile:${id}`, outcome: 'requested', detail: { email: target.email } })
  try {
    const kind = await resendAccess(target.email, setPasswordUrl())
    await audit(user, { action: 'staff.resend_link', product: null, target: `profile:${id}`, outcome: 'succeeded', detail: { email: target.email, kind } })
    return { ok: true, target, value: kind }
  } catch (e) {
    await audit(user, { action: 'staff.resend_link', product: null, target: `profile:${id}`, outcome: 'failed', detail: { email: target.email, error: fail(e) } })
    return { ok: false, failed: fail(e), target }
  }
}

export async function deleteOp(user: CurrentUser, id: string): Promise<StaffOutcome> {
  const staff = await listStaff()
  const refused = refuseStaffChange(user, staff, { kind: 'delete', targetId: id })
  if (refused) return { ok: false, refused }
  const target = staff.find((s) => s.id === id)!
  // The audit row is the lasting record of who this was, once the profile is gone.
  const detail = { email: target.email, name: target.name, role: target.role, active: target.active }
  await audit(user, { action: 'staff.delete', product: null, target: `profile:${id}`, outcome: 'requested', detail })
  try {
    await deleteStaff(id)
    await audit(user, { action: 'staff.delete', product: null, target: `profile:${id}`, outcome: 'succeeded', detail })
    return { ok: true, target }
  } catch (e) {
    await audit(user, { action: 'staff.delete', product: null, target: `profile:${id}`, outcome: 'failed', detail: { ...detail, error: fail(e) } })
    return { ok: false, failed: fail(e), target }
  }
}

/** Who schedules (or only sees) a location's volunteer schedule. The database checks this on every schedule write. */
export async function setLocationAdminOp(user: CurrentUser, location: string, profile: string, on: boolean, access: 'schedule' | 'view'): Promise<StaffOutcome | { ok: false; refused: 'not_on_staff' | 'deactivated'; target?: StaffMember }> {
  const target = (await listStaff()).find((s) => s.id === profile)
  if (!target) return { ok: false, refused: 'not_on_staff' }
  if (on && !target.active) return { ok: false, refused: 'deactivated', target }
  const detail = { location, email: target.email, on, access }
  await audit(user, { action: 'staff.schedule_admin', product: 'volunteers', target: target.email, outcome: 'requested', detail })
  try {
    await setLocationAdmin(location, profile, on, user.email, access)
    await audit(user, { action: 'staff.schedule_admin', product: 'volunteers', target: target.email, outcome: 'succeeded', detail })
    return { ok: true, target }
  } catch (e) {
    await audit(user, { action: 'staff.schedule_admin', product: 'volunteers', target: target.email, outcome: 'failed', detail: { ...detail, error: fail(e) } })
    return { ok: false, failed: fail(e), target }
  }
}
