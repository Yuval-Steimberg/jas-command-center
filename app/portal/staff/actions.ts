'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requirePermission } from '@/lib/auth/session'
import { authMode } from '@/lib/auth/mode'
import { ROLES, ROLE_LABELS_HE } from '@/lib/auth/rbac'
import { refusalHe } from '@/lib/staff/rules'
import { deleteOp, inviteOp, resendOp, setActiveOp, setLocationAdminOp, setRoleOp, type StaffOutcome } from '@/lib/staff/ops'

/**
 * The portal's צוות והרשאות: the same staff operations as the console's
 * Settings → Staff (lib/staff/ops.ts: rules, audit, store), worded in Hebrew.
 */
export type StaffStateHe = { ok?: boolean; message?: string }

const role = z.enum(ROLES)

async function actor() {
  try {
    const user = await requirePermission('users:manage')
    if (authMode().kind !== 'supabase') return { error: 'ניהול הצוות עובד רק בהתקנה האמיתית (לא בכניסת פיתוח).' } as const
    return { user } as const
  } catch {
    return { error: 'אין לך הרשאה לנהל את הצוות.' } as const
  }
}

function said(r: StaffOutcome<unknown>, ok: string, notDone: string): StaffStateHe {
  if (r.ok) {
    revalidatePath('/portal/staff')
    revalidatePath('/settings/staff')
    return { ok: true, message: ok }
  }
  return { ok: false, message: 'refused' in r ? refusalHe(r.refused) : `${notDone}. השגיאה: ${r.failed}` }
}

const nameOf = (t: { name: string; email: string } | null | undefined) => (t ? t.name || t.email : '')

export async function inviteHe(_prev: StaffStateHe, form: FormData): Promise<StaffStateHe> {
  const a = await actor()
  if ('error' in a) return { ok: false, message: a.error }
  const input = z.object({ email: z.string().trim().toLowerCase().email().max(200), name: z.string().trim().min(1).max(100), role }).safeParse({ email: form.get('email'), name: form.get('name'), role: form.get('role') })
  if (!input.success) return { ok: false, message: 'צריך שם, כתובת מייל תקינה ותפקיד.' }
  const { email, name } = input.data
  return said(await inviteOp(a.user, email, name, input.data.role), `נשלחה הזמנה אל ${email}. בקישור שבמייל בוחרים סיסמה ונכנסים.`, 'ההזמנה לא נשלחה')
}

export async function setRoleHe(_prev: StaffStateHe, form: FormData): Promise<StaffStateHe> {
  const a = await actor()
  if ('error' in a) return { ok: false, message: a.error }
  const id = z.string().uuid().safeParse(form.get('id'))
  const r = role.safeParse(form.get('role'))
  if (!id.success || !r.success) return { ok: false, message: 'צריך לבחור תפקיד.' }
  const out = await setRoleOp(a.user, id.data, r.data)
  if (out.ok && out.value === 'unchanged') return { ok: false, message: 'זה כבר התפקיד שלו/ה.' }
  return said(out, `התפקיד של ${nameOf(out.target)} עכשיו: ${ROLE_LABELS_HE[r.data]}. זה חל מהמסך הבא שייפתח אצלו/ה.`, 'התפקיד לא שונה')
}

export async function setActiveHe(_prev: StaffStateHe, form: FormData): Promise<StaffStateHe> {
  const a = await actor()
  if ('error' in a) return { ok: false, message: a.error }
  const id = z.string().uuid().safeParse(form.get('id'))
  if (!id.success) return { ok: false, message: 'האדם לא נמצא.' }
  const active = form.get('active') === 'true'
  const out = await setActiveOp(a.user, id.data, active)
  return said(out, active ? `${nameOf(out.target)} יכול/ה להיכנס שוב.` : `הגישה של ${nameOf(out.target)} נחסמה. אפשר להחזיר אותה בכל רגע.`, 'לא שונה')
}

export async function resendHe(_prev: StaffStateHe, form: FormData): Promise<StaffStateHe> {
  const a = await actor()
  if ('error' in a) return { ok: false, message: a.error }
  const id = z.string().uuid().safeParse(form.get('id'))
  if (!id.success) return { ok: false, message: 'האדם לא נמצא.' }
  const out = await resendOp(a.user, id.data)
  if (!out.ok) return said(out, '', 'הקישור לא נשלח')
  const email = out.target!.email
  return { ok: true, message: out.value === 'invite' ? `נשלחה הזמנה חדשה אל ${email}.` : `נשלח אל ${email} קישור לבחירת סיסמה חדשה.` }
}

export async function deleteHe(_prev: StaffStateHe, form: FormData): Promise<StaffStateHe> {
  const a = await actor()
  if ('error' in a) return { ok: false, message: a.error }
  const id = z.string().uuid().safeParse(form.get('id'))
  if (!id.success) return { ok: false, message: 'האדם לא נמצא.' }
  const out = await deleteOp(a.user, id.data)
  return said(out, `${nameOf(out.target)} נמחק/ה מהצוות.`, 'לא נמחק')
}

export async function setPlaceHe(_prev: StaffStateHe, form: FormData): Promise<StaffStateHe> {
  const a = await actor()
  if ('error' in a) return { ok: false, message: a.error }
  const input = z.object({ location: z.string().uuid(), profile: z.string().uuid(), on: z.enum(['1', '0']), access: z.enum(['schedule', 'view']).default('schedule') })
    .safeParse({ location: form.get('location'), profile: form.get('profile'), on: form.get('on'), access: form.get('access') ?? undefined })
  if (!input.success) return { ok: false, message: 'צריך לבחור אדם.' }
  const { location, profile, access } = input.data
  const on = input.data.on === '1'
  const out = await setLocationAdminOp(a.user, location, profile, on, access)
  if (!out.ok && 'refused' in out && out.refused === 'not_on_staff') return { ok: false, message: 'האדם הזה לא ברשימת הצוות.' }
  if (!out.ok && 'refused' in out && out.refused === 'deactivated') return { ok: false, message: `הגישה של ${nameOf(out.target)} חסומה. קודם צריך להחזיר אותה.` }
  const who = nameOf(out.target)
  return said(out, !on ? `${who} כבר לא רואה את הלוח של המקום הזה.` : access === 'view' ? `${who} רואה עכשיו את הלוח של המקום (בלי לשנות).` : `${who} משבץ/ת עכשיו את המקום הזה.`, 'לא שונה')
}
