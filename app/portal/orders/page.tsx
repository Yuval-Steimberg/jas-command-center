import Link from 'next/link'
import { ArrowRight, Search } from 'lucide-react'
import { getSession, requirePageAccess } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { listWebsiteOrders, ORDER_STATUSES } from '@/lib/integrations/website/manage'
import { formatAgorot, shekelsToAgorot } from '@/lib/money'
import { formatDayTime } from '@/lib/format'
import { orderStatusHe } from '@/lib/portal/website-he'
import { cn } from '@/lib/cn'
import { OrderStatusFormHe } from './forms'

export const dynamic = 'force-dynamic'

const ils = (v: number | null | undefined) => (v == null ? '—' : formatAgorot(shekelsToAgorot(v)))
const TONE: Record<string, string> = { paid: 'bg-warn/10 text-warn', processing: 'bg-sage-soft text-forest', shipped: 'bg-sage-soft text-forest', delivered: 'bg-ok/10 text-ok', cancelled: 'bg-sunken text-muted', pending: 'bg-sunken text-muted' }
const FILTERS: [string, string][] = [['', 'הכול'], ['paid', 'צריך להכין'], ['processing', 'בהכנה'], ['shipped', 'נשלח'], ['delivered', 'נמסר']]

/**
 * הזמנות מהאתר, in Hebrew, inside the portal (owner, 2026-12-13). Same read
 * and the same fulfilment write as the console's /website/orders; payment,
 * cancellation and refunds stay with Grow and the website.
 */
export default async function PortalOrdersPage({ searchParams }: { searchParams?: { q?: string; status?: string } }) {
  await requirePageAccess('website:read')
  const s = (await getSession())!
  const pii = can(s.user.role, 'website:read_pii', s.overrides)
  const operate = can(s.user.role, 'website:operate', s.overrides)
  const raw = (typeof searchParams?.q === 'string' ? searchParams.q : '').trim().slice(0, 100)
  const q = pii ? raw : raw.replace(/[^A-Za-z0-9-]/g, '')
  const status = ORDER_STATUSES.find((x) => x === searchParams?.status)
  const r = await listWebsiteOrders(q, status)
  const href = (st: string) => `/portal/orders?${new URLSearchParams({ ...(st ? { status: st } : {}), ...(raw ? { q: raw } : {}) })}`

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/portal" className="-ms-2 mb-3 inline-flex h-11 items-center gap-1.5 rounded-full px-2 text-sm text-muted hover:bg-sunken hover:text-ink">
        <ArrowRight aria-hidden className="size-4" />
        חזרה לפורטל
      </Link>
      <h1 className="text-2xl font-extrabold text-ink">הזמנות מהאתר</h1>
      <p className="mt-1 text-base text-muted">הזמנות ששולמו באתר. כשמכינים, שולחים ומוסרים, מעדכנים כאן את המצב. תשלומים, ביטולים והחזרים נעשים ב-Grow.</p>

      <form action="/portal/orders" className="mt-5 flex gap-2">
        {status ? <input type="hidden" name="status" value={status} /> : null}
        <label className="min-w-0 flex-1"><span className="sr-only">חיפוש</span>
          <input name="q" defaultValue={raw} dir="auto" maxLength={100} placeholder={pii ? 'מספר הזמנה, שם, מייל או טלפון' : 'מספר הזמנה'} className="h-11 w-full rounded-md border border-line bg-surface px-3 text-base text-ink" />
        </label>
        <button aria-label="חיפוש" className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface hover:bg-sunken"><Search aria-hidden className="size-5" /></button>
      </form>
      <nav aria-label="סינון לפי מצב" className="mt-3 flex flex-wrap gap-2">
        {FILTERS.map(([v, label]) => (
          <Link key={v} href={href(v)} aria-current={(status ?? '') === v ? 'page' : undefined} className={cn('inline-flex h-11 items-center rounded-full px-4 text-sm font-medium', (status ?? '') === v ? 'bg-sage text-forest' : 'border border-line bg-surface text-ink hover:bg-sunken')}>{label}</Link>
        ))}
      </nav>

      {r.state !== 'ok' ? (
        <p role="alert" className="mt-5 rounded-lg border border-warn/30 bg-warn/5 px-4 py-3 text-sm text-warn">
          {r.state === 'not_configured' ? 'החיבור לאתר לא מוגדר, ולכן אי אפשר להציג הזמנות.' : 'ההזמנות לא נטענו מהאתר עכשיו. נסו לרענן בעוד רגע.'}
        </p>
      ) : !r.data.length ? (
        <p className="mt-6 text-base text-muted">אין הזמנות שמתאימות.</p>
      ) : (
        <ul className="mt-5 flex flex-col gap-3">
          {r.data.map((o) => (
            <li key={o.id} className="rounded-lg border border-line bg-surface">
              <details>
                <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                  <span className={cn('inline-flex h-7 items-center rounded-full px-3 text-sm font-medium', TONE[o.status] ?? 'bg-sunken text-muted')}>{orderStatusHe(o.status)}</span>
                  <span dir="auto" className="min-w-0 flex-1 truncate text-base font-bold text-ink">{pii ? o.customer_name ?? '—' : <span dir="ltr">{o.order_number}</span>}</span>
                  <span className="text-base font-bold text-ink">{ils(o.total)}</span>
                  <span className="w-full text-sm text-muted">הזמנה <span dir="ltr">{o.order_number}</span> · {formatDayTime(o.created_at)}</span>
                </summary>
                <div className="flex flex-col gap-4 border-t border-line px-4 py-3">
                  <ul className="flex flex-col gap-1 text-base">
                    {(o.items ?? []).map((it, i) => (
                      <li key={i} className="flex justify-between gap-3"><span dir="auto">{it.name_he || it.name_en || 'פריט'}{it.quantity > 1 ? ` × ${it.quantity}` : ''}</span><span>{ils(it.price * it.quantity)}</span></li>
                    ))}
                    {o.items == null ? <li className="text-sm text-muted">לא הצלחנו לקרוא את הפריטים.</li> : null}
                  </ul>
                  <p className="text-sm text-muted">משלוח {ils(o.shipping)}{o.discount ? ` · הנחה ${ils(o.discount)}` : ''} · סה״כ {ils(o.total)}{o.paid_at ? ` · שולם ${formatDayTime(o.paid_at)}` : ''}</p>
                  {pii ? (
                    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                      {o.customer_phone ? <a href={`tel:${o.customer_phone}`} dir="ltr" className="underline-offset-2 hover:underline">{o.customer_phone}</a> : null}
                      {o.customer_email ? <a href={`mailto:${o.customer_email}`} dir="ltr" className="break-all underline-offset-2 hover:underline">{o.customer_email}</a> : null}
                    </p>
                  ) : null}
                  {pii && o.notes ? <p dir="auto" className="whitespace-pre-wrap rounded-md bg-sunken px-3 py-2 text-sm">{o.notes}</p> : null}
                  {operate ? <OrderStatusFormHe id={o.id} orderNumber={o.order_number} status={o.status} /> : <p className="text-sm text-muted">התפקיד שלך רואה הזמנות ולא משנה אותן.</p>}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
      {r.state === 'ok' && r.data.length === 100 ? <p className="mt-3 text-sm text-muted">מוצגות 100 ההזמנות האחרונות. לחיפוש של הזמנה ישנה, כתבו את המספר שלה.</p> : null}
    </div>
  )
}
