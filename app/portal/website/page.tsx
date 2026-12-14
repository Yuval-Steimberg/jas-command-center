import Link from 'next/link'
import { ArrowLeft, ArrowRight, BadgePercent, Clock, ExternalLink, Handshake, Mail, MessageSquareText, Newspaper, Package, PenLine, Star } from 'lucide-react'
import { getSession, requirePageAccess } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { getWebsiteSnapshot } from '@/lib/integrations/website/adapter'
import { listWebsiteInquiries, listWebsiteOrders } from '@/lib/integrations/website/manage'
import { resolveRange } from '@/lib/range'
import { formatAgorot, shekelsToAgorot } from '@/lib/money'
import { formatChange, formatCount, formatPct } from '@/lib/format'
import { appUrls } from '@/lib/portal/service'
import { resolveDestination } from '@/lib/portal/model'
import { cn } from '@/lib/cn'
import { usesSiteChat } from '@/lib/portal/site-chat-access'

export const dynamic = 'force-dynamic'

const ils = (v: number) => formatAgorot(shekelsToAgorot(v), { whole: true })
const card = 'rounded-lg border border-line bg-surface p-4'

/** The website manager's screens, in Hebrew, for the owner (2026-12-14). */
const ADMIN = [
  ['/portal/website/chat', 'שינוי באתר בשיחה', 'כתבו או צלמו מה לשנות. Claude מכין, אתם מאשרים.', MessageSquareText],
  ['/portal/website/texts', 'טקסטים ותמונות', 'כל הטקסטים, הרשימות והתמונות, עמוד אחרי עמוד', PenLine],
  ['/portal/website/products', 'מוצרים בחנות', 'מוצר חדש, מחיר, תמונות, קטגוריות', Package],
  ['/portal/website/reviews', 'ביקורות', 'אישור, הסתרה ותשובה', Star],
  ['/portal/website/blog', 'הבלוג', 'כתבה חדשה, עריכה ופרסום', Newspaper],
  ['/portal/website/newsletter', 'דיוור במייל', 'שליחה לנרשמים והיסטוריה', Mail],
  ['/portal/website/discounts', 'קודי הנחה', 'הוספה, עריכה וכיבוי', BadgePercent],
  ['/portal/website/partners', 'שותפים', 'הלוגואים בדף הבית', Handshake],
  ['/portal/website/hours', 'שעות תשלום באתר', 'מתי אפשר לשלם בחנות באתר', Clock],
] as const

type K = { value: number | null; change: number | null; status: string; previousStatus: string }
const NUMBERS: [string, 'revenue' | 'orders' | 'visitors' | 'conversionRate', (n: number) => string, string][] = [
  ['מכירות', 'revenue', ils, 'רק הזמנות ששולמו'],
  ['הזמנות ששולמו', 'orders', formatCount, ''],
  ['מבקרים', 'visitors', formatCount, 'אנשים שונים שנכנסו לאתר'],
  ['קנו מתוך המבקרים', 'conversionRate', (v) => formatPct(v), 'כמה מהביקורים נגמרו בקנייה'],
]

/**
 * מה קורה באתר, in Hebrew, inside the portal (owner, 2026-12-13): the last 7
 * days against the 7 before, what is waiting for someone, and the way to each
 * website page. Every figure is the website's own MetricsSnapshot, as on the
 * console's /website; a number the website cannot give is said, never a 0.
 */
export default async function PortalWebsitePage() {
  await requirePageAccess('website:read')
  const s = (await getSession())!
  const pii = can(s.user.role, 'website:read_pii', s.overrides)
  const chat = usesSiteChat(s.user.role) && can(s.user.role, 'website:write', s.overrides)
  const [snap, toPrepare, messages] = await Promise.all([
    getWebsiteSnapshot(resolveRange('7d')),
    listWebsiteOrders('', 'paid'),
    pii ? listWebsiteInquiries('open') : Promise.resolve(null),
  ])
  const apps = appUrls()
  const site = resolveDestination('app:website', apps)
  const shop = resolveDestination('app:website/shop', apps)

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/portal" className="-ms-2 mb-3 inline-flex h-11 items-center gap-1.5 rounded-full px-2 text-sm text-muted hover:bg-sunken hover:text-ink">
        <ArrowRight aria-hidden className="size-4" />
        חזרה לפורטל
      </Link>
      <h1 className="text-2xl font-extrabold text-ink">מה קורה באתר</h1>
      <p className="mt-1 text-base text-muted">7 הימים האחרונים, לעומת 7 הימים שלפניהם.</p>

      {chat ? (
        <>
          <h2 className="mt-6 text-lg font-bold text-ink">ניהול האתר</h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {ADMIN.map(([href, title, sub, Icon]) => (
              <li key={href}>
                <Link href={href} className={cn(card, 'flex h-full min-h-14 items-center gap-3 hover:bg-sunken')}>
                  <Icon aria-hidden className="size-6 shrink-0 text-forest" strokeWidth={1.75} />
                  <span className="flex-1">
                    <span className="block text-base font-bold text-ink">{title}</span>
                    <span className="block text-sm text-muted">{sub}</span>
                  </span>
                  <ArrowLeft aria-hidden className="size-5 shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {snap.state !== 'ok' ? (
        <p role="alert" className="mt-5 rounded-lg border border-warn/30 bg-warn/5 px-4 py-3 text-sm text-warn">
          {snap.state === 'not_configured' ? 'החיבור לנתוני האתר לא מוגדר, ולכן אין מספרים.' : 'המספרים לא נטענו מהאתר עכשיו. נסו לרענן בעוד רגע.'}
        </p>
      ) : (
        <ul className="mt-5 grid grid-cols-2 gap-3">
          {NUMBERS.map(([label, key, f, hint]) => {
            const k = snap.data.kpis[key] as K
            const known = k.status !== 'unavailable' && k.value != null
            const change = k.status === 'ok' && k.previousStatus === 'ok' ? formatChange(k.change) : null
            return (
              <li key={key} className={card}>
                <div className="text-sm text-muted">{label}</div>
                <div className="mt-1 text-2xl font-extrabold text-ink" dir="ltr" style={{ textAlign: 'right' }}>{known ? f(k.value!) : 'אין נתון'}</div>
                {change ? <div className="text-sm text-muted">שבוע קודם: <span dir="ltr">{change}</span></div> : null}
                {k.status === 'partial' ? <div className="text-sm text-warn">נתונים חלקיים</div> : null}
                {hint ? <div className="mt-1 text-xs text-muted">{hint}</div> : null}
              </li>
            )
          })}
        </ul>
      )}

      <h2 className="mt-8 text-lg font-bold text-ink">מחכה לטיפול</h2>
      <ul className="mt-3 flex flex-col gap-3">
        <li>
          <Link href="/portal/orders?status=paid" className={cn(card, 'flex min-h-14 items-center justify-between gap-3 hover:bg-sunken')}>
            <span>
              <span className="block text-base font-bold text-ink">הזמנות שצריך להכין</span>
              <span className="block text-sm text-muted">
                {toPrepare.state !== 'ok' ? 'לא נטען עכשיו' : toPrepare.data.length === 0 ? 'אין. הכול בטיפול.' : toPrepare.data.length === 1 ? 'הזמנה אחת שולמה ועוד לא הוכנה' : `${toPrepare.data.length === 100 ? '100+' : toPrepare.data.length} הזמנות שולמו ועוד לא הוכנו`}
              </span>
            </span>
            <ArrowLeft aria-hidden className="size-5 shrink-0 text-muted" />
          </Link>
        </li>
        {messages ? (
          <li>
            <Link href="/portal/messages" className={cn(card, 'flex min-h-14 items-center justify-between gap-3 hover:bg-sunken')}>
              <span>
                <span className="block text-base font-bold text-ink">הודעות מהאתר</span>
                <span className="block text-sm text-muted">
                  {messages.state !== 'ok' ? 'לא נטען עכשיו' : !messages.data.openCount ? 'אין הודעות פתוחות' : messages.data.openCount === 1 ? 'הודעה אחת מחכה לתשובה' : `${messages.data.openCount} הודעות מחכות לתשובה`}
                </span>
              </span>
              <ArrowLeft aria-hidden className="size-5 shrink-0 text-muted" />
            </Link>
          </li>
        ) : null}
      </ul>

      {site.ok || shop.ok ? (
        <>
          <h2 className="mt-8 text-lg font-bold text-ink">לראות את האתר</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {[site.ok ? ['האתר', site.href] : null, shop.ok ? ['החנות באתר', shop.href] : null].filter(Boolean).map((x) => (
              <a key={x![1]} href={x![1]} target="_blank" rel="noreferrer noopener" className="inline-flex h-11 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-sunken">
                {x![0]}<ExternalLink aria-hidden className="size-4" /><span className="sr-only">(נפתח בלשונית חדשה)</span>
              </a>
            ))}
          </div>
        </>
      ) : null}
    </div>
  )
}
