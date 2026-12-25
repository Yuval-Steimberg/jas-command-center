import Link from 'next/link'
import { ChevronLeft, Mic } from 'lucide-react'
import { getSession, requirePageAccess } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { OpsSetupError } from '@/lib/ops/store'
import { getWeeklyStore } from '@/lib/weekly/store'
import { getWeeklyReadStore } from '@/lib/weekly/reads'
import { weekLabel, type WeeklyRecord } from '@/lib/weekly/model'
import { Notice, PortalPage, pill } from '@/components/portal/page-shell'
import { formatDay } from '@/lib/format'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'JAS · הסיכום השבועי' }

/**
 * Every published weekly summary, newest first. Whoever may write them also
 * sees drafts and the "סיכום חדש" button; for everyone else this page reads
 * published rows only.
 */
export default async function WeeklyListPage() {
  await requirePageAccess('weekly:read')
  const s = (await getSession())!
  const write = can(s.user.role, 'weekly:write', s.overrides)
  let rows: WeeklyRecord[] = []
  let problem: 'setup' | 'error' | null = null
  try {
    rows = await getWeeklyStore().list({ includeDrafts: write, limit: 60 })
  } catch (e) {
    problem = e instanceof OpsSetupError ? 'setup' : 'error'
  }
  const drafts = rows.filter((r) => r.status === 'draft')
  const published = rows.filter((r) => r.status === 'published')
  const [latest, ...older] = published
  // Whoever writes summaries sees how many people opened each one (null = unknown, e.g. before 0024).
  let opened: Map<string, number> | null = null
  if (write && published.length) {
    try {
      opened = await getWeeklyReadStore().counts(published.map((r) => r.id))
    } catch {
      opened = null
    }
  }
  const openedText = (id: string) => (opened ? ` · נפתח ע״י ${opened.get(id) ?? 0}` : '')

  return (
    <PortalPage
      title="הסיכום השבועי"
      intro="מה קרה השבוע ב-JAS ומה מחכה לנו, בכמה דקות קריאה."
      actions={
        write && problem === null ? (
          <Link href="/portal/weekly/new" className={`${pill} bg-forest text-cream hover:bg-forest/90`}>
            <Mic aria-hidden className="size-4" /> סיכום חדש
          </Link>
        ) : null
      }
    >
      {problem === 'setup' ? (
        <Notice>{write ? 'טבלת הסיכומים עוד לא קיימת. צריך להריץ את supabase/migrations/0023_weekly_reports.sql ב-Supabase של מערכת הניהול, ואז לרענן.' : 'הסיכומים השבועיים עוד לא הופעלו.'}</Notice>
      ) : problem === 'error' ? (
        <Notice>לא הצלחנו לקרוא את הסיכומים עכשיו. נסו לרענן בעוד רגע.</Notice>
      ) : null}

      {drafts.length ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-bold text-muted">טיוטות (רק את/ה רואה אותן)</h2>
          <ul className="flex flex-col gap-2">
            {drafts.map((r) => (
              <li key={r.id}>
                <Link href={`/portal/weekly/${r.id}/edit`} className="flex min-h-14 items-center gap-3 rounded-lg border border-dashed border-line bg-surface px-4 py-3 hover:bg-sunken">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-ink">{r.report.title}</span>
                    <span className="block text-sm text-muted">{weekLabel(r.weekStart)} · טיוטה</span>
                  </span>
                  <ChevronLeft aria-hidden className="size-5 shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {latest ? (
        <Link href={`/portal/weekly/${latest.id}`} className="block rounded-xl border border-forest/30 bg-surface p-5 shadow-card hover:bg-sunken">
          <span className="text-xs font-semibold tracking-[0.14em] text-muted">השבוע האחרון · {weekLabel(latest.weekStart)}{openedText(latest.id)}</span>
          <span className="mt-1 block text-2xl font-extrabold text-forest">{latest.report.title}</span>
          {latest.report.headline ? <span className="mt-2 block text-base text-ink/85">{latest.report.headline}</span> : null}
          <span className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-forest">
            לקריאת הסיכום <ChevronLeft aria-hidden className="size-4" />
          </span>
        </Link>
      ) : problem === null ? (
        <p className="rounded-lg border border-line bg-surface p-5 text-base text-muted">{write ? 'עוד לא פורסם סיכום. לוחצים "סיכום חדש", מספרים על השבוע, ו-Claude מכין טיוטה לבדיקה.' : 'עוד לא פורסם סיכום שבועי.'}</p>
      ) : null}

      {older.length ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-bold text-muted">שבועות קודמים</h2>
          <ul className="flex flex-col gap-2">
            {older.map((r) => (
              <li key={r.id}>
                <Link href={`/portal/weekly/${r.id}`} className="flex min-h-14 items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3 hover:bg-sunken">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-ink">{r.report.title}</span>
                    <span className="block text-sm text-muted">{weekLabel(r.weekStart)}{r.publishedAt ? ` · פורסם ${formatDay(r.publishedAt)}` : ''}{openedText(r.id)}</span>
                  </span>
                  <ChevronLeft aria-hidden className="size-5 shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </PortalPage>
  )
}
