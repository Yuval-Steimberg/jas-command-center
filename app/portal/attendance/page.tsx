import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { getSession, requirePageAccess } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { loadOps } from '@/lib/ops/guard'
import { loadVolunteerWindow } from '@/lib/volunteer-store'
import { hoursText } from '@/lib/volunteers/rules'
import { israelTime } from '@/lib/volunteers/time'
import { ATTENDANCE_STAFF_HE, shiftWhenHe, volunteerHe } from '@/lib/portal/volunteers-he'
import { cn } from '@/lib/cn'
import { HeOpButtons } from '@/components/portal/he-form'
import { Notice, PortalPage, card } from '@/components/portal/page-shell'
import { attendanceHe } from './actions'

export const dynamic = 'force-dynamic'

const H = 3_600_000
const TONE = { present: 'bg-ok/10 text-ok', absent: 'bg-bad/10 text-bad', excused: 'bg-sunken text-ink', unknown: 'bg-warn/10 text-warn' } as const

/**
 * עדכון נוכחות, in Hebrew, inside the portal (owner, 2026-12-13). Shifts of
 * the last three days and today; tap a shift, then mark each person. The same
 * attendance write as the console's shift page: hours come only from here.
 */
export default async function PortalAttendancePage({ searchParams }: { searchParams?: { shift?: string } }) {
  await requirePageAccess('volunteers:read')
  const s = (await getSession())!
  const pii = can(s.user.role, 'volunteers:read_pii', s.overrides)
  const operate = can(s.user.role, 'volunteers:operate', s.overrides)
  const now = Date.now()
  const res = await loadOps(() => loadVolunteerWindow(new Date(now - 3 * 24 * H).toISOString(), new Date(now + 24 * H).toISOString(), now))

  return (
    <PortalPage title="עדכון נוכחות" intro="מי הגיע למשמרת. בוחרים משמרת, ומסמנים כל אחד. השעות של המתנדבים נספרות רק ממה שמסומן כאן.">
      {!res.ok ? <Notice>לא הצלחנו לקרוא את המשמרות עכשיו. נסו לרענן בעוד רגע.</Notice> : (() => {
        const d = res.data
        const who = new Map(d.volunteers.map((v) => [v.id, v]))
        // Shifts that have started (or start within the hour), newest first; cancelled ones are not marked.
        const shifts = d.views
          .filter((v) => v.shift.status === 'open' && v.activity.status !== 'cancelled' && Date.parse(v.shift.startsAt) - H <= now)
          .sort((a, b) => b.shift.startsAt.localeCompare(a.shift.startsAt))
        const open = shifts.find((v) => v.shift.id === searchParams?.shift)
        if (!shifts.length) return <p className="text-base text-muted">אין משמרות מהימים האחרונים או מהיום.</p>
        if (!open) {
          return (
            <ul className="flex flex-col gap-3">
              {shifts.map((v) => {
                const mine = d.signups.filter((x) => x.shiftId === v.shift.id && x.status === 'confirmed')
                const left = mine.filter((x) => x.attendance === 'unknown').length
                return (
                  <li key={v.shift.id}>
                    <Link href={`/portal/attendance?shift=${v.shift.id}`} className="flex min-h-16 items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3 hover:bg-sunken">
                      <span className="min-w-0 flex-1">
                        <span dir="auto" className="block text-base font-bold text-ink">{v.activity.title}{v.shift.label ? ` · ${v.shift.label}` : ''}</span>
                        <span className="block text-sm text-muted">{shiftWhenHe(v.shift)} · {mine.length} רשומים</span>
                      </span>
                      <span className={cn('inline-flex h-7 shrink-0 items-center rounded-full px-3 text-sm font-medium', left ? 'bg-warn/10 text-warn' : 'bg-ok/10 text-ok')}>{left ? `${left} עוד לא סומנו` : 'הכול סומן'}</span>
                      <ChevronLeft aria-hidden className="size-5 text-muted" />
                    </Link>
                  </li>
                )
              })}
            </ul>
          )
        }
        const people = d.signups.filter((x) => x.shiftId === open.shift.id && x.status === 'confirmed')
        return (
          <section className={card}>
            <Link href="/portal/attendance" className="text-sm text-muted underline underline-offset-2">לכל המשמרות</Link>
            <h2 dir="auto" className="mt-2 text-lg font-bold text-ink">{open.activity.title}{open.shift.label ? ` · ${open.shift.label}` : ''}</h2>
            <p className="text-sm text-muted">{shiftWhenHe(open.shift)}{open.activity.locationName ? <> · <bdi>{open.activity.locationName}</bdi></> : null}</p>
            {!people.length ? <p className="mt-3 text-base text-muted">אף אחד לא רשום למשמרת הזו.</p> : (
              <ul className="mt-3 flex flex-col divide-y divide-line">
                {people.map((x) => (
                  <li key={x.id} className="flex flex-col gap-2 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span dir="auto" className="flex-1 text-base font-medium text-ink">{volunteerHe(who.get(x.volunteerId), pii)}</span>
                      <span className={cn('inline-flex h-7 items-center rounded-full px-3 text-sm font-medium', TONE[x.attendance])}>{ATTENDANCE_STAFF_HE[x.attendance]}</span>
                      {x.checkInAt ? <span className="text-sm text-muted" dir="ltr">{israelTime(x.checkInAt)}–{x.checkOutAt ? israelTime(x.checkOutAt) : '…'}</span> : null}
                      {x.minutes != null ? <span className="text-sm text-muted">{hoursText(x.minutes)} שעות</span> : null}
                    </div>
                    {operate ? (
                      <HeOpButtons action={attendanceHe} hidden={{ signupId: x.id, shiftId: open.shift.id, version: x.version }} ops={[
                        ...(!x.checkInAt ? [{ op: 'check_in', label: 'הגיע/ה עכשיו' }] : []),
                        ...(x.checkInAt && !x.checkOutAt ? [{ op: 'check_out', label: 'יצא/ה עכשיו' }] : []),
                        ...(x.attendance !== 'present' || x.attendanceMethod !== 'full_shift' ? [{ op: 'full_shift', label: 'כל המשמרת', tone: 'primary' as const }] : []),
                        ...(x.attendance !== 'absent' ? [{ op: 'absent', label: 'לא הגיע/ה', tone: 'bad' as const }] : []),
                        ...(x.attendance !== 'excused' ? [{ op: 'excused', label: 'שוחרר/ה' }] : []),
                        ...(x.attendance !== 'unknown' ? [{ op: 'reset', label: 'ניקוי הסימון' }] : []),
                      ]} />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {!operate ? <p className="mt-3 text-sm text-muted">התפקיד שלך יכול לראות את הנוכחות, לא לסמן.</p> : null}
          </section>
        )
      })()}
    </PortalPage>
  )
}
