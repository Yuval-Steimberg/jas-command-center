import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowRight, ExternalLink, LayoutDashboard, MessagesSquare } from 'lucide-react'
import { getSession } from '@/lib/auth/session'
import { env } from '@/lib/env'
import { designAgentLevel, usesDesignAgent } from '@/lib/portal/design-agent-access'

export const dynamic = 'force-dynamic'

const PROBLEM: Record<string, string> = {
  not_allowed: 'מרכז הבקרה של הסוכן פתוח רק ליעל וליובל. השיחה עם הסוכן פתוחה לכל הצוות.',
  not_configured: 'החיבור לסוכן העיצוב עוד לא מוגדר במערכת, ולכן אי אפשר להיכנס מכאן.',
}

/**
 * סוכן העיצוב in the portal (yuval, 2026-12-13): the design agent that works over Telegram, now also
 * in the browser. Two ways in, both signed in automatically as this person (/portal/design-agent/open):
 * a chat of their own (type, speak, send photos and documents, approve designs) and the agent's
 * control center. The chat is open to the whole team (2026-12-29); the control center, and the
 * agent's owner abilities, only to DESIGN_AGENT_OWNERS. The sign-in route and the agent check again.
 */
export default async function DesignAgentPage({ searchParams }: { searchParams?: { problem?: string } }) {
  const s = await getSession()
  if (!s) redirect(`/login?next=${encodeURIComponent('/portal/design-agent')}`)
  const allowed = usesDesignAgent(s.user.email)
  const owner = designAgentLevel(s.user.email) === 'owner'
  const configured = !!(env().designAgent.url && env().designAgent.adminToken)
  const problem = !allowed ? PROBLEM.not_allowed! : !configured ? PROBLEM.not_configured! : searchParams?.problem ? PROBLEM[searchParams.problem] : undefined

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/portal" className="-ms-2 mb-3 inline-flex h-11 items-center gap-1.5 rounded-full px-2 text-sm text-muted hover:bg-sunken hover:text-ink">
        <ArrowRight aria-hidden className="size-4" />
        חזרה לפורטל
      </Link>
      <h1 className="text-2xl font-extrabold text-ink">סוכן העיצוב</h1>
      <p className="mt-1 text-base text-muted">
        המעצב של JAS: פליירים, דפי מידע, תעודות, מצגות ועוד. כותבים לו מה צריך, והוא מכין עיצוב בשפה של JAS.
      </p>

      {problem ? (
        <p role="alert" className="mt-5 rounded-lg border border-warn/30 bg-warn/5 px-4 py-3 text-sm text-warn">{problem}</p>
      ) : null}

      {allowed && configured ? (
        <ul className="mt-5 flex flex-col gap-3">
          <li>
            <a href="/portal/design-agent/open?to=chat" target="_blank" rel="noopener" className="flex min-h-20 items-center gap-4 rounded-lg bg-forest px-5 py-4 text-cream shadow-card hover:bg-forest/90">
              <MessagesSquare aria-hidden className="size-7 shrink-0" strokeWidth={1.75} />
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-bold">שיחה עם הסוכן</span>
                <span className="block text-sm text-cream/85">צ׳אט כמו בטלגרם: כותבים, מצרפים תמונה או מסמך, ומאשרים את העיצוב</span>
              </span>
              <ExternalLink aria-label="נפתח בלשונית חדשה" className="size-5 shrink-0" strokeWidth={1.75} />
            </a>
          </li>
          {owner ? (
          <li>
            <a href="/portal/design-agent/open?to=system" target="_blank" rel="noopener" className="flex min-h-20 items-center gap-4 rounded-lg border border-line bg-surface px-5 py-4 text-ink shadow-card hover:bg-sunken">
              <LayoutDashboard aria-hidden className="size-7 shrink-0 text-forest" strokeWidth={1.75} />
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-bold">מרכז הבקרה של הסוכן</span>
                <span className="block text-sm text-muted">משימות, אישורים, עלויות והגדרות הסוכן (באנגלית)</span>
              </span>
              <ExternalLink aria-label="נפתח בלשונית חדשה" className="size-5 shrink-0 text-muted" strokeWidth={1.75} />
            </a>
          </li>
          ) : null}
        </ul>
      ) : null}

      <div className="mt-6 rounded-lg border border-line bg-surface p-4 text-sm text-muted">
        <p className="font-bold text-ink">טוב לדעת</p>
        <ul className="mt-2 list-disc space-y-1 ps-5">
          <li>הכניסה אוטומטית, בלי סיסמה נוספת. היא נשמרת ל-12 שעות.</li>
          <li>{owner ? 'לכל אחד שיחה משלו בדפדפן. היא נפרדת מהשיחה בטלגרם.' : 'לכל אחד שיחה משלו. אף אחד אחר בצוות לא רואה אותה בצ׳אט שלו.'}</li>
          {owner ? null : <li>שינוי בשפה המותגית של JAS עצמה (צבעים, גופנים, לוגו) עובר דרך יעל או יובל.</li>}
          <li>תמונות נשלחות מוקטנות, ומסמכים עד 5MB (PDF, Word, PowerPoint).</li>
        </ul>
      </div>
    </div>
  )
}
