import Link from 'next/link'
import { AlertTriangle, ArrowRight, CheckCircle2, CircleHelp, XCircle, type LucideIcon } from 'lucide-react'
import { requirePageAccess } from '@/lib/auth/session'
import { liveHealth } from '@/lib/live'
import { getDeployments } from '@/lib/integrations/vercel/deployments'
import type { HealthStatus } from '@/lib/integrations/types'
import type { Product } from '@/lib/auth/rbac'
import { formatDayTime } from '@/lib/format'
import { cn } from '@/lib/cn'

export const dynamic = 'force-dynamic'

/** The five systems, in the words the team uses, and what each one is for. */
const SYSTEM_HE: Partial<Record<Product, { name: string; what: string }>> = {
  website: { name: 'האתר', what: 'החנות באתר, הזמנות, טפסים ותוכן' },
  gift_cards: { name: 'שוברי המתנה', what: 'קנייה, שליחה ומימוש של שוברים' },
  furniture: { name: 'אפליקציית המיפוי והאיסוף', what: 'פרויקטי הפינוי, הדירות והפריטים' },
  design_agent: { name: 'סוכן העיצוב', what: 'העוזר בוואטסאפ ובטלגרם של צוות העיצוב' },
  map: { name: 'המפה השכונתית', what: 'המקומות במפה שהציבור רואה' },
}

const STATUS_HE: Record<HealthStatus, { word: string; meaning: string; icon: LucideIcon; tone: string }> = {
  operational: { word: 'עובד', meaning: 'הבדיקה עכשיו הצליחה.', icon: CheckCircle2, tone: 'text-ok bg-ok/10' },
  degraded: { word: 'עובד חלקית', meaning: 'חלק מהבדיקות נכשלו. ייתכן שחלק מהמסכים לא יציגו נתונים.', icon: AlertTriangle, tone: 'text-warn bg-warn/10' },
  down: { word: 'לא עובד', meaning: 'אי אפשר להגיע למערכת עכשיו. כדאי להודיע למי שמתחזק את המערכות.', icon: XCircle, tone: 'text-bad bg-bad/10' },
  unknown: { word: 'לא נבדק', meaning: 'חסרות הגדרות לחיבור, ולכן אי אפשר לבדוק אותה מכאן.', icon: CircleHelp, tone: 'text-muted bg-sunken' },
}

const card = 'rounded-lg border border-line bg-surface p-4 sm:p-5'

/**
 * מצב המערכות, in Hebrew, inside the portal (owner, 2026-12-13). The same
 * live checks as the console's /integrations (liveHealth: green only after a
 * live probe succeeded), said in one word and one sentence per system; the
 * technical detail is folded away for whoever is fixing it.
 */
export default async function PortalSystemsPage() {
  await requirePageAccess('integrations:read')
  const [health, deployments] = await Promise.all([liveHealth(), getDeployments()])
  const bad = health.filter((h) => h.status === 'down' || h.status === 'degraded').length
  const failedDeploys = deployments.state === 'ok' ? deployments.data.filter((d) => d.latestFailed) : []

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/portal" className="-ms-2 mb-3 inline-flex h-11 items-center gap-1.5 rounded-full px-2 text-sm text-muted hover:bg-sunken hover:text-ink">
        <ArrowRight aria-hidden className="size-4" />
        חזרה לפורטל
      </Link>
      <h1 className="text-2xl font-extrabold text-ink">מצב המערכות</h1>
      <p className="mt-1 text-base text-muted">האם כל מערכת עובדת ברגע זה. הבדיקה רצה עכשיו, כשנכנסתם לדף.</p>

      <p role="status" className={cn('mt-5 rounded-lg px-4 py-3 text-base font-medium', bad || failedDeploys.length ? 'bg-warn/10 text-warn' : 'bg-ok/10 text-ok')}>
        {bad ? `${bad === 1 ? 'מערכת אחת לא עובדת' : `${bad} מערכות לא עובדות`} כמו שצריך. הפירוט למטה.` : failedDeploys.length ? 'כל המערכות עובדות, אבל עדכון אחרון נכשל (פירוט למטה).' : 'הכול עובד.'}
      </p>

      <ul className="mt-5 flex flex-col gap-3">
        {health.map((h) => {
          const sys = SYSTEM_HE[h.product] ?? { name: h.product, what: '' }
          const st = STATUS_HE[h.status]
          const Icon = st.icon
          const problems = h.checks.filter((c) => c.status !== 'operational')
          return (
            <li key={h.product} className={card}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-ink">{sys.name}</h2>
                  {sys.what ? <p className="text-sm text-muted">{sys.what}</p> : null}
                </div>
                <span className={cn('inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-bold', st.tone)}>
                  <Icon aria-hidden className="size-4" />
                  {st.word}
                </span>
              </div>
              {h.status !== 'operational' ? <p className="mt-2 text-sm text-ink">{st.meaning}</p> : null}
              {problems.length ? (
                <details className="mt-2">
                  <summary className="inline-flex h-11 cursor-pointer items-center text-sm text-muted underline-offset-2 hover:underline">פירוט טכני (למי שמתקן)</summary>
                  <ul dir="ltr" className="mt-1 flex flex-col gap-1 text-start text-xs text-muted">
                    {problems.map((c) => <li key={c.name}><span className="font-medium">{c.name}</span>: {c.detail}</li>)}
                  </ul>
                </details>
              ) : null}
            </li>
          )
        })}
      </ul>

      <section aria-labelledby="deploys" className="mt-8">
        <h2 id="deploys" className="text-lg font-bold text-ink">עדכוני גרסה</h2>
        <p className="mt-1 text-sm text-muted">מתי כל מערכת עודכנה לאחרונה. עדכון שנכשל לא מפיל את המערכת: הגרסה הקודמת ממשיכה לרוץ.</p>
        {deployments.state !== 'ok' ? (
          <p className="mt-3 text-sm text-muted">אי אפשר לקרוא עכשיו את רשימת העדכונים{deployments.state === 'not_configured' ? ' (החיבור לא מוגדר)' : ''}.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface">
            {deployments.data.map((d) => (
              <li key={d.project} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span dir="ltr" className="font-medium text-ink">{d.project}</span>
                <span className={d.latestFailed ? 'text-warn' : 'text-muted'}>
                  {d.live ? `עודכן ${formatDayTime(d.live.createdAt)}` : 'אין גרסה פעילה ברשימה'}
                  {d.latestFailed ? ' · העדכון האחרון נכשל' : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
