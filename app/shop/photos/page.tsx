import Link from 'next/link'
import { Camera, Globe } from 'lucide-react'
import { getSession, requirePageAccess } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { getOpsStore } from '@/lib/ops'
import { loadOps } from '@/lib/ops/guard'
import { AVAILABLE } from '@/lib/inventory/model'
import { ANGLE_LABEL_HE, missingAngles } from '@/lib/inventory/angles'
import { formatAgorot } from '@/lib/money'
import { Thumb } from '@/components/shop/bits'

export const dynamic = 'force-dynamic'

const SHOWN = 150

/**
 * "תמונות חסרות": pieces a buyer can still buy that lack angles (a side and a
 * back view, and a close-up or a wear photo), the ones on the website first,
 * then the most expensive. Each opens the item's angle panel. Read-only here.
 */
export default async function MissingPhotosPage({ searchParams }: { searchParams?: { all?: string } }) {
  await requirePageAccess('inventory:read')
  const s = (await getSession())!
  const write = can(s.user.role, 'inventory:write', s.overrides)
  const onlineOnly = searchParams?.all !== '1'
  const res = await loadOps(async () => {
    const items = await getOpsStore().listItems({ statuses: [...AVAILABLE], limit: 5000 })
    const rows = missingAngles(items, AVAILABLE)
    return { rows: onlineOnly ? rows.filter((r) => r.online) : rows, online: rows.filter((r) => r.online).length, total: rows.length }
  })

  const tab = (on: boolean) => `inline-flex min-h-11 items-center rounded-full border px-4 text-sm ${on ? 'border-forest bg-sage-soft font-medium text-forest' : 'border-line text-muted hover:bg-sunken hover:text-ink'}`
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold text-ink">תמונות חסרות</h1>
        <p className="text-sm text-muted">
          פריטים שאין להם עדיין תמונות מהצד, מאחור, ומקרוב או של סימני שימוש. הקונים באתר סומכים על מה שהם רואים, אז מתחילים מהפריטים באתר ומהיקרים.
          {write ? ' כל תמונה נשמרת מיד ומגיעה גם לאתר, כמו שצולמה.' : ''}
        </p>
      </div>
      {res.ok ? (
        <nav aria-label="אילו פריטים" className="flex flex-wrap gap-2">
          <Link href="/shop/photos" aria-current={onlineOnly ? 'true' : undefined} className={tab(onlineOnly)}><span className="num">באתר ({res.data.online})</span></Link>
          <Link href="/shop/photos?all=1" aria-current={!onlineOnly ? 'true' : undefined} className={tab(!onlineOnly)}><span className="num">כל המלאי ({res.data.total})</span></Link>
        </nav>
      ) : null}
      {!res.ok ? (
        <p role="alert" dir="auto" className="rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm text-bad">הרשימה לא נטענה: {res.message}</p>
      ) : res.data.rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-muted">{onlineOnly ? 'לכל הפריטים באתר יש תמונות מכל הצדדים.' : 'לכל הפריטים במלאי יש תמונות מכל הצדדים.'}</p>
      ) : (
        <>
          {res.data.rows.length > SHOWN ? <p className="num text-sm text-muted">מוצגים {SHOWN} הראשונים מתוך {res.data.rows.length}.</p> : null}
          <ul className="flex flex-col gap-3">
            {res.data.rows.slice(0, SHOWN).map(({ item, coverage, online }) => (
              <li key={item.id} className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3">
                <Thumb src={item.photoUrl} />
                <div className="min-w-0 flex-1">
                  <Link href={`/shop/items/${item.id}#angles`} dir="auto" className="block truncate font-semibold text-ink underline-offset-2 hover:underline">{item.title}</Link>
                  <p className="text-sm text-muted">
                    <span dir="ltr" className="font-mono">{item.sku}</span>
                    {online ? <> · <Globe aria-hidden className="inline h-3.5 w-3.5 align-[-2px]" /> באתר</> : null}
                    {' · '}<span className="num">{coverage.photos} {coverage.photos === 1 ? 'תמונה' : 'תמונות'}</span>
                  </p>
                  <p className="text-sm text-ink">חסר: {[...(item.photoUrl ? [] : ['תמונה ראשית']), ...coverage.missing.map((a) => (a === 'detail' ? 'מקרוב או סימני שימוש' : ANGLE_LABEL_HE[a]))].join(', ')}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2">
                  <span className="num text-lg font-bold text-ink" dir="ltr">{item.priceMinor ? formatAgorot(item.priceMinor) : '—'}</span>
                  {write ? (
                    <Link href={`/shop/items/${item.id}#angles`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line px-3 text-sm font-medium hover:bg-sunken">
                      <Camera aria-hidden className="h-4 w-4 text-forest" />לצלם
                    </Link>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
