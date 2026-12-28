import Link from 'next/link'
import { randomUUID } from 'node:crypto'
import { Search } from 'lucide-react'
import { getSession, requirePageAccess } from '@/lib/auth/session'
import { growRefundsFor } from '@/lib/sales/terminal'
import { loadOps } from '@/lib/ops/guard'
import { returnSearch } from '@/lib/sales/views'
import { formatDay } from '@/lib/format'
import { ReturnList } from '@/components/shop/return-card'

export const dynamic = 'force-dynamic'

/**
 * "החזרת פריט": find what came back (scan the label, type the code or a word,
 * or pick from the latest sales) and return it in one form. Same permission as
 * a sale: whoever may sell may take a return.
 */
export default async function ShopReturnPage({ searchParams }: { searchParams?: { q?: string } }) {
  await requirePageAccess('inventory:financial')
  const q = (searchParams?.q ?? '').slice(0, 120)
  const s = (await getSession())!
  const res = await loadOps(() => returnSearch(q, new Date(), { grow: growRefundsFor(s.user.role) }))
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold text-ink">החזרת פריט</h1>
        <p className="text-sm text-muted">סורקים את התווית או מקלידים קוד או שם. ההחזרה מחזירה את הפריט למלאי, מעדכנת את המכירה ואת הנתונים ורושמת את ההחזר הכספי. פריט שמסומן לאתר עולה אליו שוב לבד.</p>
      </div>
      <form method="get" className="flex gap-2" role="search">
        <input name="q" defaultValue={q} autoFocus enterKeyHint="search" autoComplete="off" placeholder="קוד או שם הפריט" aria-label="קוד או שם הפריט" dir="rtl" className="h-12 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 text-base" />
        <button className="inline-flex h-12 shrink-0 items-center gap-2 rounded-full border border-line px-5 text-sm font-medium hover:bg-sunken"><Search aria-hidden className="h-4 w-4" />חיפוש</button>
      </form>
      {!res.ok ? <p role="alert" dir="auto" className="rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm text-bad">{res.message}</p> : (
        <>
          <h2 className="text-base font-bold text-ink">{q ? 'נמצא' : 'מכירות אחרונות, פריטים שעדיין אצל הלקוחות'}</h2>
          {res.data.inStock.map((i) => (
            <p key={i.id} className="rounded-lg border border-line bg-surface p-3 text-sm text-muted">
              <Link href={`/shop/items/${i.id}`} dir="auto" className="font-medium text-ink underline-offset-2 hover:underline">{i.title}</Link> (<span dir="ltr">{i.sku}</span>) כבר במלאי, אין מה להחזיר.
            </p>
          ))}
          <ReturnList
            rows={res.data.candidates.map((c) => ({ c, requestId: randomUUID(), dayLabel: c.sale ? formatDay(c.sale.at) : c.item.soldAt ? formatDay(c.item.soldAt) : '' }))}
            empty={res.data.inStock.length ? null : q ? 'לא נמצא פריט שנמכר בשם או בקוד הזה.' : 'אין מכירות מ-4 החודשים האחרונים שהפריטים בהן עדיין אצל הלקוחות. אפשר לחפש לפי קוד או שם.'}
          />
        </>
      )}
    </div>
  )
}
