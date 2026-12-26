import Link from 'next/link'
import { requirePageAccess } from '@/lib/auth/session'
import { getOpsStore } from '@/lib/ops'
import { loadOps } from '@/lib/ops/guard'
import { retakeReason } from '@/lib/inventory/catalog'
import { Thumb } from '@/components/shop/bits'

export const dynamic = 'force-dynamic'

/**
 * "לצלם שוב": items on the website whose main photo the before/after check
 * (lib/inventory/photo-check.ts) found not good enough, with the reason. A new
 * main photo takes the item off the list by itself.
 */
export default async function RetakePage() {
  await requirePageAccess('inventory:read')
  const res = await loadOps(async () => {
    const items = await getOpsStore().listItems({ statuses: ['listed', 'reserved'], limit: 5000 })
    return items.flatMap((item) => {
      const reason = retakeReason(item)
      return reason ? [{ item, reason }] : []
    })
  })
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold text-ink">לצלם שוב</h1>
        <p className="text-sm text-muted">פריטים באתר שהתמונה שלהם לא מספיק טובה. כדאי לצלם על רצפה בהירה וריקה, את כל הפריט בתוך התמונה, בלי חפצים עליו. כשמחליפים את התמונה הראשית הפריט יורד מהרשימה.</p>
      </div>
      {!res.ok ? (
        <p role="alert" dir="auto" className="rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm text-bad">הרשימה לא נטענה: {res.message}</p>
      ) : res.data.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-muted">אין כרגע פריטים שסומנו לצילום חוזר.</p>
      ) : (
        <>
          <p className="num text-sm text-muted">{res.data.length} פריטים</p>
          <ul className="flex flex-col gap-3">
            {res.data.map(({ item, reason }) => (
              <li key={item.id}>
                <Link href={`/shop/items/${item.id}`} className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3 hover:bg-sunken">
                  <Thumb src={item.photoUrl} />
                  <span className="min-w-0 flex-1">
                    <span dir="auto" className="block truncate font-semibold text-ink">{item.title}</span>
                    <span dir="ltr" className="font-mono text-sm text-muted">{item.sku}</span>
                    <span dir="auto" className="block text-sm text-ink">{reason}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
