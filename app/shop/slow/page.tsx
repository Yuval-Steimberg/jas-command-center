import Link from 'next/link'
import { Globe } from 'lucide-react'
import { getSession, requirePageAccess } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { getOpsStore } from '@/lib/ops'
import { loadOps } from '@/lib/ops/guard'
import { DEFAULT_SLOW_DAYS, SLOW_DAYS, isSlowDays, slowMovers, type SlowDays } from '@/lib/inventory/slow-movers'
import { formatAgorot } from '@/lib/money'
import { formatDay } from '@/lib/format'
import { Thumb } from '@/components/shop/bits'
import { PriceDropButtons } from '@/components/shop/price-drop'

export const dynamic = 'force-dynamic'

/** Long lists stay usable on a phone; the oldest are the ones that matter. */
const SHOWN = 150

/**
 * "לא נמכר": items on the floor (in storage or listed, not at the workshop)
 * that have waited at least N days since intake, oldest first, each with
 * one-tap price drops. Built only from the items and their places.
 */
export default async function SlowPage({ searchParams }: { searchParams?: { days?: string } }) {
  await requirePageAccess('inventory:read')
  const s = (await getSession())!
  const write = can(s.user.role, 'inventory:write', s.overrides)
  const days: SlowDays = isSlowDays(searchParams?.days) ? (Number(searchParams!.days) as SlowDays) : DEFAULT_SLOW_DAYS
  const now = Date.now()
  const res = await loadOps(async () => {
    const store = getOpsStore()
    const [items, locations] = await Promise.all([store.listItems({ statuses: ['in_storage', 'listed'], limit: 5000 }), store.listLocations()])
    return slowMovers(items, locations, { minDays: days, now })
  })

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold text-ink">לא נמכר</h1>
        <p className="text-sm text-muted">
          פריטים בחנות ובאתר שמחכים הכי הרבה זמן, הוותיק ביותר ראשון. הימים נספרים מקליטת הפריט למלאי. פריטים שעברו ממערכת המלאי הקודמת שמרו את תאריך הקליטה שלהם שם, אז אצלם זה ״לפחות״.
          {write ? ' הורדת מחיר משנה אותו גם באתר, והתווית נכנסת לתור ההדפסה.' : ''}
        </p>
      </div>
      <nav aria-label="כמה זמן במלאי" className="flex flex-wrap gap-2">
        {SLOW_DAYS.map((d) => (
          <Link key={d} href={`/shop/slow?days=${d}`} aria-current={d === days ? 'true' : undefined} className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm ${d === days ? 'border-forest bg-sage-soft font-medium text-forest' : 'border-line text-muted hover:bg-sunken hover:text-ink'}`}>
            {d}+ ימים
          </Link>
        ))}
      </nav>
      {!res.ok ? (
        <p role="alert" dir="auto" className="rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm text-bad">הרשימה לא נטענה: {res.message}</p>
      ) : res.data.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-muted">אין פריטים שמחכים {days} ימים או יותר.</p>
      ) : (
        <>
          <p className="num text-sm text-muted">{res.data.length} פריטים מחכים {days} ימים או יותר{res.data.length > SHOWN ? `. מוצגים ${SHOWN} הוותיקים` : ''}.</p>
          <ul className="flex flex-col gap-3">
            {res.data.slice(0, SHOWN).map(({ item, days: d, drops }) => (
              <li key={item.id} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-3">
                <div className="flex items-center gap-3">
                  <Thumb src={item.photoUrl} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/shop/items/${item.id}`} dir="auto" className="block truncate font-semibold text-ink underline-offset-2 hover:underline">{item.title}</Link>
                    <p className="text-sm text-muted">
                      <span dir="ltr" className="font-mono">{item.sku}</span>
                      {' · '}
                      <span className="num font-semibold text-ink">{d} ימים</span> (מאז {formatDay(item.createdAt)})
                      {item.status === 'listed' ? <> · <Globe aria-label="באתר" className="inline h-3.5 w-3.5 align-[-2px]" /> באתר</> : null}
                      {item.quantity > 1 ? ` · ${item.quantity} יח׳` : ''}
                    </p>
                  </div>
                  <span className="num shrink-0 text-lg font-bold text-ink" dir="ltr">{item.priceMinor ? formatAgorot(item.priceMinor) : '—'}</span>
                </div>
                {!item.priceMinor ? (
                  <p className="text-sm text-muted">אין לפריט מחיר. <Link href={`/shop/items/${item.id}`} className="font-medium text-forest underline underline-offset-2">לקבוע מחיר</Link></p>
                ) : write && drops.length ? (
                  <PriceDropButtons id={item.id} version={item.version} fromMinor={item.priceMinor} drops={drops} title={item.title} />
                ) : null}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
