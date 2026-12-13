'use server'

import { revalidatePath } from 'next/cache'
import { attendanceAction } from '@/app/(app)/volunteers/actions'
import { failHe, type HeState } from '@/lib/portal/he-messages'

/** Attendance from the portal: the console's own action (hours only from here, permission, audit), answered in Hebrew. */
export async function attendanceHe(_p: HeState, form: FormData): Promise<HeState> {
  const r = await attendanceAction({}, form)
  revalidatePath('/portal/attendance')
  if (r.ok) {
    const h = /(\d+)h (\d+)m/.exec(r.message ?? '')
    return { ok: true, at: Date.now(), message: h ? `נשמר: ${h[1]}:${h[2]} שעות.` : 'נשמר.' }
  }
  return {
    ok: false,
    at: Date.now(),
    message: failHe(r.message, 'לא נשמר.', [
      [/in the future/i, 'שעת היציאה עוד לא הגיעה. מסמנים אחרי שיצאו.'],
      [/not started|before the shift|too early/i, 'המשמרת עוד לא התחילה.'],
    ]),
  }
}
