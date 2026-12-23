'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Check, ListPlus, Printer, X } from 'lucide-react'
import { SHEET_LAYOUTS, capacity, type SheetLayoutId } from '@/lib/inventory/label'
import { addToQueue, markPrinted, queueFree, queueHref, readQueue, removeFromQueue, useLabelQueue, writeQueue } from '@/lib/inventory/label-queue'

/** On an item: put it in (or take it out of) the A4 print queue. */
export function QueueButton({ id, autoAdd = false }: { id: string; autoAdd?: boolean }) {
  const q = useLabelQueue()
  // A just-added item needs a label: queue it once (a reload of the same page does not re-add one taken out).
  useEffect(() => {
    if (!autoAdd) return
    const key = `jas-label-queued:${id}`
    if (sessionStorage.getItem(key)) return
    sessionStorage.setItem(key, '1')
    addToQueue(id)
  }, [autoAdd, id])
  const queued = !!q?.ids.includes(id)
  return (
    <button
      type="button"
      onClick={() => (queued ? removeFromQueue(id) : addToQueue(id))}
      className={`inline-flex h-11 items-center gap-2 self-start rounded-full border px-4 text-sm font-medium ${queued ? 'border-forest bg-sage-soft text-forest' : 'border-line hover:bg-sunken'}`}
    >
      {queued ? <Check aria-hidden className="h-4 w-4" /> : <ListPlus aria-hidden className="h-4 w-4" />}
      {queued ? 'בתור ההדפסה (הסרה)' : 'הוספה לתור הדפסה'}
    </button>
  )
}

/**
 * Under the shop header while labels wait: how many, how many positions are
 * left on the sheet in the printer, and a clear "the sheet is full, print
 * now" once they meet.
 */
export function QueueBar() {
  const q = useLabelQueue()
  const path = usePathname()
  if (!q || q.ids.length === 0 || path.startsWith('/shop/labels')) return null
  const free = queueFree(q)
  const full = q.ids.length >= free
  return (
    <div className={`print:hidden border-b ${full ? 'border-forest bg-forest text-cream' : 'border-line bg-sage-soft text-forest'}`}>
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm sm:px-5">
        <Printer aria-hidden className="h-4 w-4 shrink-0" />
        <span className="flex-1 font-medium">
          {full
            ? `הדף מלא: ${q.ids.length} תוויות מחכות ונשארו ${free} מקומות בדף. זה הזמן להדפיס.`
            : `תור הדפסה: ${q.ids.length} תוויות · נשארו ${free - q.ids.length} מקומות פנויים בדף`}
        </span>
        <Link href={queueHref(q)} className={`inline-flex h-9 items-center rounded-full px-4 font-bold ${full ? 'bg-cream text-forest' : 'border border-forest'}`}>להדפסה</Link>
      </div>
    </div>
  )
}

/** On the labels page: which sheet is in the printer, where it starts, and "printed" (clears the queue, moves the start). */
export function SheetControls({ ids, layout, start, fromQueue }: { ids: string[]; layout: SheetLayoutId; start: number; fromQueue: boolean }) {
  const router = useRouter()
  const go = (l: SheetLayoutId, s: number) => {
    if (fromQueue) {
      const q = readQueue()
      writeQueue({ ...q, layout: l, start: s })
    }
    router.replace(`/shop/labels?ids=${ids.join(',')}&layout=${l}&start=${s}${fromQueue ? '&from=queue' : ''}`)
  }
  const cap = capacity(SHEET_LAYOUTS[layout])
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">סוג דף המדבקות (כתוב על האריזה)</span>
          <select value={layout} onChange={(e) => go(e.target.value as SheetLayoutId, 1)} className="h-11 rounded-md border border-line bg-surface px-3">
            {Object.values(SHEET_LAYOUTS).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">מתחילים ממקום (דף שכבר השתמשו בחלק ממנו)</span>
          <select value={start} onChange={(e) => go(layout, Number(e.target.value))} className="h-11 rounded-md border border-line bg-surface px-3" dir="ltr">
            {Array.from({ length: cap }, (_, k) => <option key={k} value={k + 1}>{k + 1}</option>)}
          </select>
        </label>
      </div>
      <p className="text-xs text-muted">בחלון ההדפסה: גודל נייר A4, שוליים: ללא, קנה מידה 100% (לא ״התאמה לדף״). כדאי להדפיס פעם ראשונה על דף רגיל ולהניח מעל דף המדבקות לבדיקה.</p>
      {fromQueue ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              markPrinted(ids)
              router.push('/shop')
            }}
            className="inline-flex h-11 items-center gap-2 rounded-full border border-forest px-4 text-sm font-bold text-forest hover:bg-sage-soft"
          >
            <Check aria-hidden className="h-4 w-4" />הדפסתי, לנקות את התור
          </button>
          <button
            type="button"
            onClick={() => {
              writeQueue({ ...readQueue(), ids: [] })
              router.push('/shop')
            }}
            className="inline-flex h-11 items-center gap-2 rounded-full border border-line px-4 text-sm text-muted hover:bg-sunken"
          >
            <X aria-hidden className="h-4 w-4" />ריקון התור בלי להדפיס
          </button>
        </div>
      ) : null}
    </div>
  )
}
