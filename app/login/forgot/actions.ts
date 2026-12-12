'use server'

import { headers } from 'next/headers'
import { z } from 'zod'
import { authMode } from '@/lib/auth/mode'
import { allowAttempt } from '@/lib/auth/rate-limit'
import { audit } from '@/lib/audit/audit'
import { env } from '@/lib/env'
import { resetTarget } from '@/lib/staff/rules'
import { listStaff, sendPasswordReset } from '@/lib/staff/store'
import { SET_PASSWORD_PATH } from '@/lib/auth/auth-link'

export type ForgotState = { sent?: boolean; error?: string }

/**
 * "Forgot password" from the sign-in page. Sends Supabase's reset email to an
 * active staff member; its link opens /login/set-password, the same page an
 * invitation and Staff → "Send new link" use. The answer is the same whether or
 * not the address is on the staff, so the page cannot be used to find out who
 * works here. Audited as the person themselves (it is their own account).
 */
export async function requestPasswordReset(_prev: ForgotState, form: FormData): Promise<ForgotState> {
  const mode = authMode()
  if (mode.kind !== 'supabase') return { error: 'איפוס סיסמה פועל רק בכניסה הרגילה של המערכת.' }
  const ip = headers().get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const email = z.string().trim().toLowerCase().email().max(200).safeParse(form.get('email'))
  if (!email.success) return { error: 'נא להקליד כתובת מייל תקינה.' }
  if (!allowAttempt(`forgot:${ip}`, Date.now(), 5) || !allowAttempt(`forgot:${email.data}`, Date.now(), 3)) {
    return { error: 'יותר מדי בקשות. נא לחכות רבע שעה ולנסות שוב.' }
  }
  const person = resetTarget(await listStaff(), email.data)
  if (!person || !person.role) return { sent: true }
  const who = { id: person.id, email: person.email, role: person.role }
  await audit(who, { action: 'auth.password_reset', product: null, target: `profile:${person.id}`, outcome: 'requested', detail: { ip } })
  try {
    await sendPasswordReset(person.email, `${env().cc.appUrl}${SET_PASSWORD_PATH}`)
  } catch (e) {
    await audit(who, { action: 'auth.password_reset', product: null, target: `profile:${person.id}`, outcome: 'failed', detail: { ip, error: e instanceof Error ? e.message : String(e) } })
    return { error: 'המייל לא נשלח כרגע. נא לנסות שוב בעוד כמה דקות, או לבקש מהבעלים קישור חדש.' }
  }
  await audit(who, { action: 'auth.password_reset', product: null, target: `profile:${person.id}`, outcome: 'succeeded', detail: { ip } })
  return { sent: true }
}
