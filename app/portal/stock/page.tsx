import Link from 'next/link'
import { Search } from 'lucide-react'
import { getSession, requirePageAccess } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { getOpsSnapshot } from '@/lib/ops/snapshot'
import { loadBreakdown, isBreakdownDays, type BreakdownDays } from '@/lib/inventory/breakdown-view'
import { BREAKDOWNS, type Breakdown } from '@/lib/inventory/breakdown'
import { formatAgorot } from '@/lib/money'
import { formatCount } from '@/lib/format'
import { cn } from '@/lib/cn'
import { Notice, PortalPage, Stat, pillQuiet } from '@/components/portal/page-shell'

export const dynamic = 'force-dynamic'

const BY_HE: Record<Breakdown, string> = { category: 'קטגוריה', colour: 'צבע', renewal: 'רמת חידוש', price: 'מחיר' }
const DAYS_HE: Record<BreakdownDays, string> = { '30': '30 ימים', '90': '3 חודשים', '365': 'שנה', all: 'מאז ומעולם' }

/**
 * ניהול מלאי, in Hebrew, inside the portal (owner, 2026-12-13): what is in
 * stock and what sold, per group, from the same snapshot and breakdown as the
 * console's /inventory and the shop home. Sales and money only with
 * inventory:reports, which the button already requires. Single items are
 * found and edited in the Hebrew shop screens.
 */
export default async function PortalStockPage({ searchParams }: { searchParams?: { by?: string; days?: string } }) {
  await requirePageAccess('inventory:read')
  const s = (await getSession())!
  const reports = can(s.user.role, 'inventory:reports', s.overrides)
  const by: Breakdown = (BREAKDOWNS as readonly string[]).includes(searchParams?.by ?? '') ? (searchParams!.by as Breakdown) : 'category'
  const days: BreakdownDays = isBreakdownDays(searchParams?.days) ? searchParams!.days as BreakdownDays : '30'
  const [snap, groups] = await Promise.all([getOpsSnapshot(), loadBreakdown(by, days, { sales: reports }).then((v) => ({ ok: true as const, v }), () => ({ ok: false as const }))])
  const href = (o: { by?: string; days?: string }) => `/portal/stock?${new URLSearchParams({ by, days, ...o })}`

  return (
    <PortalPage
      title="ניהול מלאי"
      intro="כמה יש במלאי, מה נמכר ומה ממתין. פריט מסוים מוצאים בחיפוש, ושם גם משנים מחיר, מיקום ומצב."
      actions={<Link href="/shop/items" className={pillQuiet}><Search aria-hidden className="size-4" />חיפוש פריט</Link>}
    >
      {snap.state !== 'ok' ? <Notice>לא הצלחנו לקרוא את המלאי עכשיו. נסו לרענן בעוד רגע.</Notice> : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Stat label="זמינים למכירה" value={formatCount(snap.data.items.available)} sub="במחסן או באתר" />
          <Stat label="עוד לא באתר" value={formatCount(snap.data.items.unlisted)} sub={snap.data.items.agingUnlisted ? `${formatCount(snap.data.items.agingUnlisted)} מהם יותר מחודשיים` : undefined} tone={snap.data.items.agingUnlisted ? 'warn' : undefined} />
          <Stat label="מפורסמים באתר" value={formatCount(snap.data.items.byStatus.listed)} />
          <Stat label="שמורים ללקוח" value={formatCount(snap.data.items.byStatus.reserved)} />
          <Stat label="נמכרו, עוד לא נמסרו" value={formatCount(snap.data.items.awaitingDelivery)} />
          {reports ? <Stat label="שווי לפי מחיר מבוקש" value={formatAgorot(snap.data.items.askingValueMinor, { whole: true })} sub={`${formatCount(snap.data.items.priced)} פריטים עם מחיר. זה לא הכנסה.`} /> : null}
        </ul>
      )}

      <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
        <h2 className="text-lg font-bold text-ink">לפי {BY_HE[by]}</h2>
        <nav aria-label="חלוקה לפי" className="mt-3 flex flex-wrap gap-2">
          {BREAKDOWNS.map((b) => <Link key={b} href={href({ by: b })} aria-current={b === by ? 'page' : undefined} className={cn('inline-flex h-11 items-center rounded-full px-4 text-sm font-medium', b === by ? 'bg-sage text-forest' : 'border border-line bg-surface text-ink hover:bg-sunken')}>{BY_HE[b]}</Link>)}
        </nav>
        {reports ? (
          <nav aria-label="תקופת המכירות" className="mt-2 flex flex-wrap gap-2">
            {(Object.keys(DAYS_HE) as BreakdownDays[]).map((d) => <Link key={d} href={href({ days: d })} aria-current={d === days ? 'page' : undefined} className={cn('inline-flex h-11 items-center rounded-full px-4 text-sm', d === days ? 'bg-sunken font-bold text-ink' : 'text-muted hover:text-ink')}>{DAYS_HE[d]}</Link>)}
          </nav>
        ) : null}
        {!groups.ok ? <div className="mt-3"><Notice>לא הצלחנו לחשב את החלוקה עכשיו.</Notice></div> : !groups.v.rows.length ? <p className="mt-3 text-base text-muted">אין עדיין פריטים.</p> : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[22rem] text-base">
              <thead className="text-sm text-muted">
                <tr>
                  <th className="py-2 text-start font-medium">{BY_HE[by]}</th>
                  <th className="py-2 text-start font-medium">במלאי</th>
                  {reports ? <><th className="py-2 text-start font-medium">נמכרו בחנות</th><th className="py-2 text-start font-medium">שולם בחנות</th><th className="py-2 text-start font-medium">נמכרו באתר</th></> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {groups.v.rows.map((r) => (
                  <tr key={r.group}>
                    <td dir="auto" className="py-2 font-medium text-ink">{r.group}</td>
                    <td className="py-2">{formatCount(r.stock)}</td>
                    {reports ? <><td className="py-2">{formatCount(r.soldInShop)}</td><td className="py-2">{formatAgorot(r.shopValueMinor, { whole: true })}</td><td className="py-2">{formatCount(r.soldOnline)}</td></> : null}
                  </tr>
                ))}
              </tbody>
            </table>
            {groups.v.capped ? <p className="mt-2 text-sm text-muted">יש יותר פריטים ממה שנספר כאן, ולכן המספרים חלקיים.</p> : null}
            {reports ? <p className="mt-2 text-sm text-muted">מכירות באתר נספרות ולא מתומחרות כאן: הכסף שלהן בדוחות האתר.</p> : null}
          </div>
        )}
      </section>
    </PortalPage>
  )
}
