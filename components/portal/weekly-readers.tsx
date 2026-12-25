import 'server-only'
import { Eye } from 'lucide-react'
import { authMode } from '@/lib/auth/mode'
import { can } from '@/lib/auth/rbac'
import { OpsSetupError } from '@/lib/ops/store'
import { listStaff } from '@/lib/staff/store'
import { getWeeklyReadStore } from '@/lib/weekly/reads'
import { readersOf, type Reader } from '@/lib/weekly/model'
import { formatDayTime } from '@/lib/format'
import { Notice } from './page-shell'

/**
 * For whoever writes summaries only (the page checks weekly:write before
 * rendering this): who opened this summary and who has not yet. Never printed.
 */
export async function WeeklyReaders({ reportId }: { reportId: string }) {
  let opens
  try {
    opens = await getWeeklyReadStore().forReport(reportId)
  } catch (e) {
    return (
      <div className="mb-4 print:hidden">
        <Notice>{e instanceof OpsSetupError ? 'כדי לראות מי פתח את הסיכום צריך להריץ את supabase/migrations/0024_weekly_reads.sql ב-Supabase של מערכת הניהול.' : 'לא הצלחנו לקרוא עכשיו מי פתח את הסיכום.'}</Notice>
      </div>
    )
  }
  let staff: Reader[] | null = null
  let team: Reader[] | null = null
  if (authMode().kind === 'supabase') {
    try {
      const all = await listStaff()
      staff = all.map((p) => ({ id: p.id, name: p.name || p.email }))
      team = all.filter((p) => p.active && p.role && !can(p.role, 'weekly:write')).map((p) => ({ id: p.id, name: p.name || p.email }))
    } catch {
      // Without the staff list the opens still show, without names of who has not opened yet.
    }
  }
  const { opened, notOpened, teamSize } = readersOf(opens, staff, team)
  return (
    <details className="mb-4 rounded-lg border border-line bg-surface print:hidden" data-weekly-readers>
      <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 py-3 text-sm font-bold text-ink">
        <Eye aria-hidden className="size-4 text-muted" />
        {teamSize !== null ? `נפתח על ידי ${opened.length} מתוך ${teamSize} אנשי צוות` : `נפתח על ידי ${opened.length} אנשי צוות`}
        <span className="ms-auto text-xs font-normal text-muted">רק את/ה רואה את זה</span>
      </summary>
      <div className="flex flex-col gap-4 border-t border-line px-4 py-3 text-sm">
        {opened.length ? (
          <div>
            <h3 className="mb-1 font-bold text-ink">פתחו</h3>
            <ul className="flex flex-col gap-1">
              {opened.map((o) => (
                <li key={o.profileId} className="flex flex-wrap justify-between gap-x-3 text-ink">
                  <span>{o.name}</span>
                  <span className="text-muted" dir="ltr">
                    {formatDayTime(o.firstOpenedAt)}
                    {o.opens > 1 ? ` · ×${o.opens}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-muted">עוד אף אחד מהצוות לא פתח את הסיכום.</p>
        )}
        {notOpened?.length ? (
          <div>
            <h3 className="mb-1 font-bold text-ink">עוד לא פתחו</h3>
            <p className="text-ink">{notOpened.join(', ')}</p>
          </div>
        ) : null}
        <p className="text-xs text-muted">נרשם כשמישהו פותח את הסיכום בפורטל (מתי לראשונה, וכמה פעמים). זה לא אומר שקרא עד הסוף. פתיחות מלפני שהתכונה עלתה לא ידועות, וגם לא פתיחות של מי שכותב סיכומים.</p>
      </div>
    </details>
  )
}
