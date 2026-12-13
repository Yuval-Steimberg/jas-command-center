'use server'

import { saveContact } from '@/lib/crm/save-contact'
import { failHe, type HeState } from '@/lib/portal/he-messages'

/** לקוח חדש from the portal: the console's own save (duplicates refused, permission, audit), answered in Hebrew. */
export async function saveCustomerHe(_p: HeState, form: FormData): Promise<HeState> {
  form.delete('id') // the portal only adds; editing stays on the contact's own page
  const { res, refusal } = await saveContact(form)
  const at = Date.now()
  if (res.ok) return { ok: true, at, message: `נוסף/ה: ${String(form.get('fullName') ?? '').trim()}.` }
  if (refusal === 'no_name') return { ok: false, at, message: 'צריך לכתוב שם.' }
  if (refusal === 'bad_email') return { ok: false, at, message: 'כתובת המייל לא תקינה.' }
  if (refusal === 'bad_phone') return { ok: false, at, message: 'מספר הטלפון לא תקין (מספר ישראלי, למשל 050-123-4567).' }
  if (refusal && typeof refusal === 'object') return { ok: false, at, message: `${refusal.duplicate === 'email' ? 'המייל הזה' : 'הטלפון הזה'} כבר שייך ל${refusal.name}. לא נוסף כפול.` }
  return { ok: false, at, message: failHe(res.message) }
}
