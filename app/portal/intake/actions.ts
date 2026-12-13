'use server'

import { revalidatePath } from 'next/cache'
import { intakeAction } from '@/app/(app)/inventory/actions'
import { failHe, type HeState } from '@/lib/portal/he-messages'

/** קליטת איסוף למלאי from the portal: the console's own intake (permission, audit, one item per field item), answered in Hebrew. */
export async function intakeHe(_p: HeState, form: FormData): Promise<HeState> {
  const r = await intakeAction({}, form)
  revalidatePath('/portal/intake')
  const m = r.message ?? ''
  const took = /Took in (\d+) item\(s\): ([^.]+)\./.exec(m)
  const skipped = /Skipped (\d+)/.exec(m)
  if (took) {
    return { ok: true, at: Date.now(), message: `נקלטו ${took[1]} פריטים למלאי (${took[2]}).${skipped ? ` ${skipped[1]} לא נקלטו, כי כבר נמצאים במלאי או שהשתנו.` : ''}` }
  }
  return {
    ok: false,
    at: Date.now(),
    message: failHe(m, 'שום פריט לא נקלט.', [
      [/Tick at least one/i, 'סמנו לפחות פריט אחד.'],
      [/at most (\d+)/i, 'אפשר לקלוט עד 100 פריטים בכל פעם. שום פריט לא נקלט.'],
      [/asking price/i, 'המחיר צריך להיות מספר בשקלים.'],
      [/field app could not be read/i, 'לא הצלחנו לקרוא את אפליקציית המיפוי, ולכן שום פריט לא נקלט. נסו שוב בעוד רגע.'],
      [/Nothing was taken in/i, 'שום פריט לא נקלט: כנראה שכבר נמצאים במלאי. רעננו את הדף.'],
    ]),
  }
}
