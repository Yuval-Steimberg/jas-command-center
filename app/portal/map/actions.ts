'use server'

import { revalidatePath } from 'next/cache'
import { proposePlaceAction, removePlaceAction } from '@/app/(app)/map/actions'
import { failHe, type HeState } from '@/lib/portal/he-messages'

const MAP_HE: [RegExp, string][] = [
  [/Give a reason/i, 'כתבו בקצרה למה (לפחות 3 תווים).'],
  [/^name:/i, 'חסר שם למקום.'],
  [/^(lat|lng):/i, 'קווי הרוחב והאורך לא תקינים. העתיקו אותם מגוגל מפות (שני מספרים, למשל 32.0853, 34.7818).'],
  [/^cat:/i, 'בחרו קטגוריה.'],
  [/anchor/i, 'את החנות עצמה אי אפשר להסיר מהמפה.'],
  [/GITHUB_TOKEN|Bad credentials|401/i, 'החיבור למאגר של המפה לא מוגדר, ולכן אי אפשר לשלוח שינוי מכאן.'],
]

const sent = (r: { ok?: boolean; message?: string; url?: string }, what: string): HeState =>
  r.ok
    ? { ok: true, at: Date.now(), url: r.url, message: `${what} נשלח לאישור. המפה תתעדכן אחרי שיאשרו אותו ב-GitHub.` }
    : { ok: false, at: Date.now(), message: failHe(r.message, 'לא נשלח.', MAP_HE) }

/** Add or edit a place from the portal: the console's own action (a pull request on the map repository, audited), in Hebrew. */
export async function proposePlaceHe(_p: HeState, form: FormData): Promise<HeState> {
  const r = await proposePlaceAction({}, form)
  revalidatePath('/portal/map')
  return sent(r, form.get('id') ? 'השינוי' : 'המקום החדש')
}

export async function removePlaceHe(_p: HeState, form: FormData): Promise<HeState> {
  const r = await removePlaceAction({}, form)
  revalidatePath('/portal/map')
  return sent(r, 'בקשת ההסרה')
}
