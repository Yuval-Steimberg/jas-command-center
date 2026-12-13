'use server'

import { revalidatePath } from 'next/cache'
import { createProjectAction } from '@/app/(app)/furniture/manage-actions'
import { failHe, type HeState } from '@/lib/portal/he-messages'

const FIELD_HE: [RegExp, string][] = [
  [/no active account in the field app/i, 'אין לך משתמש פעיל באפליקציית המיפוי עם אותו מייל, ולכן אי אפשר לפתוח פרויקט בשמך. צריך להוסיף אותך שם קודם.'],
  [/needs migration|migration 2026/i, 'מסד הנתונים של אפליקציית המיפוי צריך עדכון לפני שאפשר לפתוח פרויקט מכאן. פנו למי שמתחזק את המערכות.'],
  [/needs a name/i, 'צריך לתת לפרויקט שם.'],
  [/buildings are not valid/i, 'פרטי הבניינים לא תקינים. בדקו את המספרים.'],
  [/not all of its buildings/i, 'הפרויקט נפתח, אבל לא כל הבניינים והדירות נוצרו. פתחו אותו באפליקציה והוסיפו את החסר.'],
]

/** פרויקט חדש from the portal: the console's own action (permission, audit, the field app's endpoint), answered in Hebrew. */
export async function createProjectHe(_p: HeState & { id?: string }, form: FormData): Promise<HeState & { id?: string }> {
  const r = await createProjectAction({}, form)
  revalidatePath('/portal/projects')
  if (r.ok) {
    const m = /(\d+) building.*?(\d+) apartment/i.exec(r.message ?? '')
    return { ok: true, id: r.id, at: Date.now(), message: m ? `הפרויקט נפתח, עם ${m[1]} בניינים ו-${m[2]} דירות.` : 'הפרויקט נפתח.' }
  }
  return { ok: false, at: Date.now(), message: failHe(r.message, 'הפרויקט לא נפתח.', FIELD_HE) }
}
