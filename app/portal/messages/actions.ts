'use server'

import { revalidatePath } from 'next/cache'
import { setInquiryHandledAction } from '@/app/(app)/website/actions'

export type MessageState = { ok?: boolean; message?: string }

/**
 * "טופל" / "החזרה לפתוחות" from the portal: the console's own action (the
 * permission checks, the audit and the website write live there, once), with
 * its answer said in Hebrew.
 */
export async function setHandledHe(_prev: MessageState, form: FormData): Promise<MessageState> {
  const r = await setInquiryHandledAction({}, form)
  revalidatePath('/portal/messages')
  if (r.ok) return { ok: true, message: form.get('handled') === 'true' ? 'סומן כטופל.' : 'הוחזר לפתוחות.' }
  const m = r.message ?? ''
  if (/permission/i.test(m)) return { ok: false, message: 'אין לך הרשאה לסמן הודעות.' }
  if (/customer details/i.test(m)) return { ok: false, message: 'התפקיד שלך לא רואה פרטי לקוחות.' }
  if (/changed since|409|stale/i.test(m)) return { ok: false, message: 'מישהו אחר עדכן את ההודעה בינתיים. רעננו את הדף.' }
  return { ok: false, message: `לא נשמר. ${m}` }
}
