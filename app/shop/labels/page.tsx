import Link from 'next/link'
import { LabelSheet } from '@/components/inventory/label-sheet'
import { PrintButton } from '@/components/shop/print-button'
import { getOpsStore } from '@/lib/ops'
import { loadOps } from '@/lib/ops/guard'
import { LABEL_ROLL, labelFormat } from '@/lib/inventory/label'

export const dynamic = 'force-dynamic'

/**
 * Labels from the shop, in Hebrew. ?ids=a,b,c · ?format=sheet for A4 paper
 * (default: one 62 × 40 mm label per page, for the label printer) ·
 * ?print=1 opens the print sheet by itself.
 */
export default async function ShopLabelsPage({ searchParams }: { searchParams: { ids?: string; format?: string; print?: string } }) {
  const ids = (searchParams.ids ?? '').split(',').map((x) => x.trim()).filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200)
  const format = labelFormat(searchParams.format)
  const res = ids.length ? await loadOps(() => getOpsStore().listItems({ ids })) : null
  const href = (f: 'roll' | 'sheet') => `/shop/labels?ids=${ids.join(',')}${f === 'sheet' ? '&format=sheet' : ''}`
  const seg = (on: boolean) => `inline-flex h-11 flex-1 items-center justify-center rounded-full border px-4 text-sm font-medium sm:flex-none ${on ? 'border-forest bg-forest text-cream' : 'border-line hover:bg-sunken'}`
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 print:hidden">
        <h1 className="text-2xl font-bold text-ink">הדפסת תוויות</h1>
        <p className="text-sm text-muted">בכל תווית: המחיר, הקוד, ברקוד לסורק של החנות ו-QR שנפתח במצלמת הטלפון.</p>
        {ids.length ? (
          <div className="flex gap-2" role="group" aria-label="סוג הדפסה">
            <Link href={href('roll')} aria-current={format === 'roll' ? 'true' : undefined} className={seg(format === 'roll')}>מדפסת מדבקות ({LABEL_ROLL.widthMm}×{LABEL_ROLL.heightMm} מ״מ)</Link>
            <Link href={href('sheet')} aria-current={format === 'sheet' ? 'true' : undefined} className={seg(format === 'sheet')}>דף A4 רגיל</Link>
          </div>
        ) : null}
        {format === 'roll' && ids.length ? <p className="text-xs text-muted">בחלון ההדפסה: בוחרים את מדפסת המדבקות, גודל נייר {LABEL_ROLL.widthMm}×{LABEL_ROLL.heightMm} מ״מ, שוליים: ללא, קנה מידה 100%.</p> : null}
        {res?.ok && res.data.length ? <PrintButton label={res.data.length === 1 ? 'הדפסת התווית' : `הדפסת ${res.data.length} תוויות`} auto={searchParams.print === '1'} /> : null}
      </div>
      {!res ? <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-muted">פותחים פריט ולוחצים ״הדפסת תווית״.</p>
        : !res.ok ? <p role="alert" dir="auto" className="rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm text-bad">{res.message}</p>
        : <LabelSheet items={res.data} lang="he" format={format} />}
    </div>
  )
}
