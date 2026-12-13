import { DAY_HE, type Attendance, type Shift, type Volunteer } from '@/lib/volunteers/model'
import { israelDay, israelTime, israelWeekday } from '@/lib/volunteers/time'

/** "יום שלישי 16.12 · 09:00–13:00" (Israel time). Pure. */
export function shiftWhenHe(s: Pick<Shift, 'startsAt' | 'endsAt'>): string {
  const d = israelDay(s.startsAt)
  return `יום ${DAY_HE[israelWeekday(s.startsAt)]} ${Number(d.slice(8))}.${Number(d.slice(5, 7))} · ${israelTime(s.startsAt)}–${israelTime(s.endsAt)}`
}

/** Attendance as staff say it about someone else (the volunteer app's ATTENDANCE_HE speaks to the volunteer). */
export const ATTENDANCE_STAFF_HE: Record<Attendance, string> = { unknown: 'עוד לא סומן', present: 'הגיע/ה', absent: 'לא הגיע/ה', excused: 'שוחרר/ה' }

/** Names are personal data: without volunteers:read_pii a volunteer is a short reference, never a name. */
export function volunteerHe(v: Pick<Volunteer, 'id' | 'fullName' | 'status'> | undefined, pii: boolean): string {
  if (!v) return 'מתנדב/ת לא ידוע/ה'
  if (v.status === 'deleted') return 'מתנדב/ת שנמחק/ה'
  return pii ? v.fullName : `מתנדב/ת V-${v.id.slice(0, 6)}`
}
