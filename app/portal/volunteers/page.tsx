import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import { requirePageAccess } from '@/lib/auth/session'
import { loadOps } from '@/lib/ops/guard'
import { env } from '@/lib/env'
import { formatCount } from '@/lib/format'
import { loadVolunteerWindow } from '@/lib/volunteer-store'
import { volunteerStats, pct } from '@/lib/volunteers/analytics'
import { hoursText } from '@/lib/volunteers/rules'
import { addDays, israelDay } from '@/lib/volunteers/time'
import { shiftWhenHe } from '@/lib/portal/volunteers-he'
import { cn } from '@/lib/cn'
import { Notice, PortalPage, Stat, card, pillQuiet } from '@/components/portal/page-shell'

export const dynamic = 'force-dynamic'

const D = 86_400_000

/**
 * ניהול מתנדבים, in Hebrew, inside the portal (owner, 2026-12-13): how many,
 * what needs a hand this week, and the next two weeks. The same read and the
 * same definitions as the console's /volunteers (volunteerStats; hours only
 * from recorded attendance). Names are not shown here at all.
 */
export default async function PortalVolunteersPage() {
  await requirePageAccess('volunteers:read')
  const now = Date.now()
  const today = israelDay(now)
  const res = await loadOps(() => loadVolunteerWindow(new Date(now - 62 * D).toISOString(), new Date(now + 15 * D).toISOString(), now))
  const app = env().volunteers.appUrl

  return (
    <PortalPage
      title="ניהול מתנדבים"
      intro="כמה מתנדבים יש, מה צריך תשומת לב השבוע, ומה מתוכנן בשבועיים הקרובים."
      actions={<>
        <Link href="/portal/attendance" className={pillQuiet}>עדכון נוכחות</Link>
        {app ? <a href={app} target="_blank" rel="noreferrer" className={pillQuiet}>אפליקציית המתנדבים<ExternalLink aria-label="נפתח בלשונית חדשה" className="size-4" /></a> : null}
      </>}
    >
      {!res.ok ? <Notice>לא הצלחנו לקרוא את נתוני המתנדבים עכשיו. נסו לרענן בעוד רגע.</Notice> : (() => {
        const d = res.data
        const stats = volunteerStats(d, { from: addDays(today, -29), to: today }, now)
        const live = d.views.filter((v) => v.shift.status === 'open' && v.activity.status === 'published')
        const next14 = live.filter((v) => Date.parse(v.shift.startsAt) > now && Date.parse(v.shift.startsAt) < now + 14 * D).sort((a, b) => a.shift.startsAt.localeCompare(b.shift.startsAt))
        const short = next14.filter((v) => Date.parse(v.shift.startsAt) < now + 7 * D && v.counts.confirmed < v.shift.minVolunteers)
        const unrecorded = d.views.filter((v) => Date.parse(v.shift.endsAt) <= now && Date.parse(v.shift.endsAt) > now - 30 * D && v.shift.status === 'open' && d.signups.some((x) => x.shiftId === v.shift.id && x.status === 'confirmed' && x.attendance === 'unknown'))
        return (
          <>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Stat label="רשומים" value={formatCount(stats.registered)} sub={`${formatCount(stats.newRegistrations)} חדשים ב-30 יום`} />
              <Stat label="פעילים" value={formatCount(stats.active90)} sub="הגיעו לפחות פעם ב-90 יום" />
              <Stat label="הגיעו ב-30 יום" value={formatCount(stats.attendees)} sub={`${formatCount(stats.attended)} הגעות`} />
              <Stat label="שעות ב-30 יום" value={hoursText(stats.minutes)} sub="רק נוכחות שסומנה" />
              <Stat label="הגיעו מתוך מי שנרשם" value={pct(stats.attendanceRate)} tone={stats.attendanceRate != null && stats.attendanceRate < 0.7 ? 'warn' : undefined} />
              <Stat label="משמרות בשבועיים הקרובים" value={formatCount(next14.length)} sub={`${formatCount(next14.reduce((n, v) => n + v.places, 0))} מקומות פנויים`} />
            </ul>

            {short.length || unrecorded.length ? (
              <section className={card}>
                <h2 className="text-lg font-bold text-ink">צריך תשומת לב</h2>
                <ul className="mt-2 flex flex-col divide-y divide-line">
                  {short.map((v) => (
                    <li key={`s${v.shift.id}`} className="py-2 text-base">
                      <span className="font-medium text-warn">חסרים אנשים</span> · <bdi>{v.activity.title}</bdi> · {shiftWhenHe(v.shift)} · {v.counts.confirmed} מתוך מינימום {v.shift.minVolunteers}
                    </li>
                  ))}
                  {unrecorded.map((v) => (
                    <li key={`u${v.shift.id}`} className="py-2 text-base">
                      <Link href={`/portal/attendance?shift=${v.shift.id}`} className="underline underline-offset-2"><span className="font-medium text-warn">לא סומנה נוכחות</span> · <bdi>{v.activity.title}</bdi> · {shiftWhenHe(v.shift)}</Link>
                    </li>
                  ))}
                </ul>
                {unrecorded.length ? <p className="mt-2 text-sm text-muted">השעות של המשמרות האלה נספרות רק אחרי שמסמנים נוכחות.</p> : null}
              </section>
            ) : null}

            <section className={card}>
              <h2 className="text-lg font-bold text-ink">השבועיים הקרובים</h2>
              {!next14.length ? <p className="mt-2 text-base text-muted">אין משמרות מפורסמות בשבועיים הקרובים.</p> : (
                <ul className="mt-2 flex flex-col divide-y divide-line">
                  {next14.map((v) => {
                    const low = v.counts.confirmed < v.shift.minVolunteers
                    return (
                      <li key={v.shift.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                        <span className="min-w-0 flex-1">
                          <span dir="auto" className="block text-base font-medium text-ink">{v.activity.title}{v.shift.label ? ` · ${v.shift.label}` : ''}</span>
                          <span className="block text-sm text-muted">{shiftWhenHe(v.shift)}</span>
                        </span>
                        <span className={cn('text-sm font-medium', low ? 'text-warn' : 'text-ink')}>{v.counts.confirmed} מתוך {v.shift.capacity}{v.counts.waitlisted ? ` · ${v.counts.waitlisted} ממתינים` : ''}</span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </>
        )
      })()}
    </PortalPage>
  )
}
