'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requirePermission } from '@/lib/auth/session'
import { authMode } from '@/lib/auth/mode'
import { ROLES } from '@/lib/auth/rbac'
import { deleteOp, inviteOp, resendOp, setActiveOp, setLocationAdminOp, setRoleOp, type StaffOutcome } from '@/lib/staff/ops'

export type StaffState = { ok?: boolean; message?: string }

const role = z.enum(ROLES)

async function actor() {
  try {
    const user = await requirePermission('users:manage')
    if (authMode().kind !== 'supabase') return { error: 'Staff can only be managed when Supabase Auth is configured.' } as const
    return { user } as const
  } catch {
    return { error: 'You do not have permission to manage staff.' } as const
  }
}

/** The outcome in words; a success also refreshes both staff screens. */
function said(r: StaffOutcome<unknown>, ok: string, notDone: string): StaffState {
  if (r.ok) {
    revalidatePath('/settings/staff')
    revalidatePath('/portal/staff')
    return { ok: true, message: ok }
  }
  return { ok: false, message: 'refused' in r ? r.refused : `${notDone}: ${r.failed}` }
}

export async function inviteAction(_prev: StaffState, form: FormData): Promise<StaffState> {
  const a = await actor()
  if ('error' in a) return { ok: false, message: a.error }
  const input = z.object({ email: z.string().trim().toLowerCase().email().max(200), name: z.string().trim().min(1).max(100), role }).safeParse({ email: form.get('email'), name: form.get('name'), role: form.get('role') })
  if (!input.success) return { ok: false, message: 'Enter a name, a valid email and a role.' }
  const { email, name } = input.data
  return said(await inviteOp(a.user, email, name, input.data.role), `Invitation sent to ${email}. The link lets them set a password.`, 'Not invited')
}

export async function setRoleAction(_prev: StaffState, form: FormData): Promise<StaffState> {
  const a = await actor()
  if ('error' in a) return { ok: false, message: a.error }
  const id = z.string().uuid().safeParse(form.get('id'))
  const r = role.safeParse(form.get('role'))
  if (!id.success || !r.success) return { ok: false, message: 'Pick a role.' }
  const out = await setRoleOp(a.user, id.data, r.data)
  if (out.ok && out.value === 'unchanged') return { ok: false, message: 'They already have that role.' }
  return said(out, 'Role changed. It applies on their next page load.', 'Not changed')
}

export async function setActiveAction(_prev: StaffState, form: FormData): Promise<StaffState> {
  const a = await actor()
  if ('error' in a) return { ok: false, message: a.error }
  const id = z.string().uuid().safeParse(form.get('id'))
  if (!id.success) return { ok: false, message: 'Invalid person.' }
  const active = form.get('active') === 'true'
  return said(await setActiveOp(a.user, id.data, active), active ? 'Reactivated.' : 'Deactivated. They are signed out on their next page load.', 'Not changed')
}

export async function resendAction(_prev: StaffState, form: FormData): Promise<StaffState> {
  const a = await actor()
  if ('error' in a) return { ok: false, message: a.error }
  const id = z.string().uuid().safeParse(form.get('id'))
  if (!id.success) return { ok: false, message: 'Invalid person.' }
  const out = await resendOp(a.user, id.data)
  if (!out.ok) return said(out, '', 'Not sent')
  const email = out.target!.email
  return { ok: true, message: out.value === 'invite' ? `New invitation sent to ${email}.` : `${email} had already accepted, so Supabase sent a password-reset link instead.` }
}

export async function deleteAction(_prev: StaffState, form: FormData): Promise<StaffState> {
  const a = await actor()
  if ('error' in a) return { ok: false, message: a.error }
  const id = z.string().uuid().safeParse(form.get('id'))
  if (!id.success) return { ok: false, message: 'Invalid person.' }
  const out = await deleteOp(a.user, id.data)
  return said(out, `Deleted ${out.target?.email ?? ''}.`, 'Not deleted')
}

/** Who schedules volunteers at a location (Dafna for Sharon's Workshop). The database checks this on every schedule write. */
export async function setLocationAdminAction(_prev: StaffState, form: FormData): Promise<StaffState> {
  const a = await actor()
  if ('error' in a) return { ok: false, message: a.error }
  const input = z.object({ location: z.string().uuid(), profile: z.string().uuid(), on: z.enum(['1', '0']), access: z.enum(['schedule', 'view']).default('schedule') })
    .safeParse({ location: form.get('location'), profile: form.get('profile'), on: form.get('on'), access: form.get('access') ?? undefined })
  if (!input.success) return { ok: false, message: 'Pick a person.' }
  const { location, profile, access } = input.data
  const on = input.data.on === '1'
  const out = await setLocationAdminOp(a.user, location, profile, on, access)
  if (!out.ok && 'refused' in out && out.refused === 'not_on_staff') return { ok: false, message: 'That person is not on the staff list.' }
  if (!out.ok && 'refused' in out && out.refused === 'deactivated') return { ok: false, message: `${out.target?.email} is deactivated.` }
  const email = out.target?.email ?? ''
  return said(out, !on ? `${email} no longer has access to this location's schedule.` : access === 'view' ? `${email} can now see this location's schedule (no changes).` : `${email} can now schedule this location.`, 'Not changed')
}
