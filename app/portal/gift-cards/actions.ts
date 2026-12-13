'use server'

import { resendCardAction } from '@/app/(app)/gift-cards/actions'
import { failHe, type HeState } from '@/lib/portal/he-messages'

/** "שליחה חוזרת" from the portal: the gift card system's own resend through the console's action (permission, both audit logs). */
export async function resendCardHe(_p: HeState, form: FormData): Promise<HeState> {
  const why = String(form.get('why') ?? '').trim()
  form.set('reason', why.length >= 3 ? `פורטל: ${why}` : 'שליחה חוזרת מפורטל הצוות')
  const r = await resendCardAction({}, form)
  return r.ok
    ? { ok: true, at: Date.now(), message: 'נשלח שוב. מערכת השוברים העבירה את המייל לשליחה.' }
    : { ok: false, at: Date.now(), message: failHe(r.message, 'לא נשלח.') }
}
