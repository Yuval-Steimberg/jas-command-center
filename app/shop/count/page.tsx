import { StockCount } from '@/components/shop/stock-count'
import { getOpsStore } from '@/lib/ops'
import { loadOps } from '@/lib/ops/guard'
import { requirePageAccess } from '@/lib/auth/session'
import type { CountItem } from '@/lib/inventory/stock-count'

export const dynamic = 'force-dynamic'

/**
 * Stock count: scan every label on the floor, see what is missing and what is
 * somewhere the record does not expect. Read-only: the count lives in this
 * browser until "סיום"; fixes are made on each item's own page.
 */
export default async function StockCountPage() {
  await requirePageAccess('inventory:read')
  const res = await loadOps(async () => {
    const store = getOpsStore()
    const [items, locations] = await Promise.all([store.listItems({ limit: 5000 }), store.listLocations()])
    return {
      items: items.map((i): CountItem => ({ id: i.id, sku: i.sku, previousSku: i.previousSku ?? null, title: i.title, status: i.status, locationId: i.locationId })),
      locations: locations.map((l) => ({ id: l.id, name: l.name })),
    }
  })
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold text-ink">ספירת מלאי</h1>
        <p className="text-sm text-muted">סורקים את התווית של כל פריט במקום. בסוף רואים מה חסר, ומה נמצא במקום שהמערכת לא מצפה לו. הספירה לא משנה שום פריט: מתקנים מדף הפריט.</p>
      </div>
      {res.ok ? <StockCount items={res.data.items} locations={res.data.locations} /> : <p role="alert" dir="auto" className="rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm text-bad">{res.message}</p>}
    </div>
  )
}
