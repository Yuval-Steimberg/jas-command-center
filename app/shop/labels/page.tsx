import Link from 'next/link'
import { cookies } from 'next/headers'
import { LabelSheet } from '@/components/inventory/label-sheet'
import { PrintButton } from '@/components/shop/print-button'
import { PrintedControls, RememberFormat, SheetControls } from '@/components/shop/label-queue'
import { getOpsStore } from '@/lib/ops'
import { loadOps } from '@/lib/ops/guard'
import { LABEL_ROLL, capacity, clampStart, freeSlots, labelFormat, sheetLayout } from '@/lib/inventory/label'
import type { Item } from '@/lib/ops/types'

export const dynamic = 'force-dynamic'

/**
 * Labels from the shop, in Hebrew. ?ids=a,b,c in the order to print.
 * Default: A4 sticker sheets (?layout=24|21|14, ?start=N skips used
 * positions). ?format=roll = one 62 × 40 mm label per page for a label
 * printer. ?print=1 opens the print sheet by itself (label printer only: on
 * a sheet the start position is checked first). ?from=queue = the print queue.
 */
export default async function ShopLabelsPage({ searchParams }: { searchParams: { ids?: string; format?: string; layout?: string; start?: string; print?: string; from?: string } }) {
  const ids = [...new Set((searchParams.ids ?? '').split(',').map((x) => x.trim().toLowerCase()).filter((x) => /^[0-9a-f-]{36}$/.test(x)))].slice(0, 200)
  // No format in the address: the one this computer chose last (a cookie), so a shop with a label printer
  // gets the label printer by default, and with print=1 a single tap on the item page prints.
  const chosen = searchParams.format === 'roll' || searchParams.format === 'sheet' ? searchParams.format : null
  const format = labelFormat(chosen ?? cookies().get('jas-label-format')?.value)
  const layout = sheetLayout(searchParams.layout)
  const start = clampStart(searchParams.start, layout)
  const fromQueue = searchParams.from === 'queue'
  const fromDue = searchParams.from === 'due'
  const res = ids.length ? await loadOps(() => getOpsStore().listItems({ ids })) : null
  // Keep the order the ids were given (the queue's order), not the store's.
  const items = res?.ok ? ids.map((id) => res.data.find((i) => i.id === id)).filter((i): i is Item => !!i) : []
  const base = `/shop/labels?ids=${ids.join(',')}${fromQueue ? '&from=queue' : fromDue ? '&from=due' : ''}`
  // Where "הדפסתי" lands: the shop home after the queue, the due list after it, else the one item printed.
  const back = fromQueue ? '/shop' : fromDue || ids.length !== 1 ? '/shop/labels/due' : `/shop/items/${ids[0]}`
  const seg = (on: boolean) => `inline-flex h-11 flex-1 items-center justify-center rounded-full border px-4 text-sm font-medium sm:flex-none ${on ? 'border-forest bg-forest text-cream' : 'border-line hover:bg-sunken'}`
  const free = freeSlots(layout, start)
  return (
    <div className="flex flex-col gap-4">
      {chosen ? <RememberFormat format={chosen} /> : null}
      <div className="flex flex-col gap-3 print:hidden">
        <h1 className="text-2xl font-bold text-ink">{fromQueue ? 'הדפסת תור התוויות' : 'הדפסת תוויות'}</h1>
        <p className="text-sm text-muted">בכל תווית: המחיר, הקוד, השם, המידות ו-QR שנסרק במצלמת הטלפון. ה-QR מכיל רק את הקישור לפריט, כך ששינוי מחיר לא הופך תווית מודפסת לשגויה: הסריקה תמיד מביאה את המחיר העדכני.</p>
        {ids.length ? (
          <div className="flex gap-2" role="group" aria-label="איפה מדפיסים">
            <Link href={`${base}&format=sheet&layout=${layout.id}&start=${start}`} aria-current={format === 'sheet' ? 'true' : undefined} className={seg(format === 'sheet')}>דף מדבקות A4</Link>
            <Link href={`${base}&format=roll`} aria-current={format === 'roll' ? 'true' : undefined} className={seg(format === 'roll')}>מדפסת מדבקות ({LABEL_ROLL.widthMm}×{LABEL_ROLL.heightMm} מ״מ)</Link>
          </div>
        ) : null}
        {format === 'sheet' && ids.length ? <SheetControls ids={ids} layout={layout.id} start={start} fromQueue={fromQueue} /> : null}
        {format === 'sheet' && items.length ? (
          <p className="text-sm text-ink">
            {items.length <= free
              ? `${items.length} תוויות, במקומות ${start}–${start + items.length - 1} מתוך ${capacity(layout)}. נשארים ${free - items.length} מקומות פנויים בדף.`
              : `${items.length} תוויות: ${free} בדף הזה ועוד ${items.length - free} בדפים הבאים.`}
          </p>
        ) : null}
        {format === 'roll' && ids.length ? <p className="text-xs text-muted">בחלון ההדפסה: בוחרים את מדפסת המדבקות, גודל נייר {LABEL_ROLL.widthMm}×{LABEL_ROLL.heightMm} מ״מ, שוליים: ללא, קנה מידה 100%.</p> : null}
        {items.length ? <PrintButton label={items.length === 1 ? 'הדפסת התווית' : `הדפסת ${items.length} תוויות`} auto={searchParams.print === '1' && format === 'roll'} /> : null}
        {items.length ? <PrintedControls ids={items.map((i) => i.id)} fromQueue={fromQueue} back={back} onSheet={format === 'sheet'} /> : null}
      </div>
      {!res ? <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-muted">פותחים פריט ולוחצים ״הדפסת תווית״ או ״הוספה לתור הדפסה״, או פותחים את <Link href="/shop/labels/due" className="font-medium text-forest underline underline-offset-2">רשימת התוויות להדפסה</Link>.</p>
        : !res.ok ? <p role="alert" dir="auto" className="rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm text-bad">{res.message}</p>
        : <LabelSheet items={items} lang="he" format={format} layout={layout} start={start} />}
    </div>
  )
}
