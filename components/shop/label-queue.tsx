'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Check, ListPlus, Printer, X } from 'lucide-react'
import { SHEET_LAYOUTS, capacity, type SheetLayoutId } from '@/lib/inventory/label'
import { recordLabelPrintsAction } from '@/app/shop/labels/actions'
import { addToQueue, addManyToQueue, markPrinted, queueFree, queueHref, queueSheets, readQueue, removeFromQueue, useLabelQueue, writeQueue } from '@/lib/inventory/label-queue'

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

/** The bar's sentence: how many labels wait and how many sheets that is. Never "the sheet is full" with places left. */
function queueText(n: number, free: number, sheets: number): string {
  if (n < free) return `תור הדפסה: ${n} תוויות · נשארו ${free - n} מקומות פנויים בדף`
  if (n === free) return `הדף מלא: ${n} תוויות ממלאות את הדף שבמדפסת. זה הזמן להדפיס.`
  return `${n} תוויות מחכות: ${sheets} דפי מדבקות (הדף שבמדפסת ועוד ${sheets - 1}). זה הזמן להדפיס.`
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
          {queueText(q.ids.length, free, queueSheets(q))}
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
    router.replace(`/shop/labels?ids=${ids.join(',')}&format=sheet&layout=${l}&start=${s}${fromQueue ? '&from=queue' : ''}`)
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
    </div>
  )
}

/**
 * After printing: record that these items carry a label at today's price (the
 * "labels to print" list then drops them) and, from the queue, clear what was
 * printed and move the start position for the next print.
 */
export function PrintedControls({ ids, fromQueue, back, onSheet }: { ids: string[]; fromQueue: boolean; back: string; onSheet: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<string | null>(null)
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await recordLabelPrintsAction(ids)
              if (fromQueue) markPrinted(ids, onSheet)
              if (r.ok) router.push(back)
              else setMsg(`${fromQueue ? 'התור נוקה, אבל ' : ''}ההדפסה לא נרשמה: ${r.message}`)
            })
          }
          className="inline-flex h-11 items-center gap-2 rounded-full border border-forest px-4 text-sm font-bold text-forest hover:bg-sage-soft disabled:opacity-60"
        >
          <Check aria-hidden className="h-4 w-4" />
          {pending ? 'רושם…' : fromQueue ? 'הדפסתי, לנקות את התור' : 'הדפסתי'}
        </button>
        {fromQueue ? (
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
        ) : null}
      </div>
      {msg ? <p role="alert" dir="auto" className="text-sm text-bad">{msg}</p> : null}
    </div>
  )
}

/** On the "labels to print" list: put a group in the queue, or mark labels that already exist. */
export function DueActions({ ids, already }: { ids: string[]; already: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            const added = addManyToQueue(ids)
            setMsg(added ? `${added} נוספו לתור ההדפסה.` : 'כולם כבר בתור.')
          }}
          className="inline-flex h-11 items-center gap-2 rounded-full border border-forest px-4 text-sm font-bold text-forest hover:bg-sage-soft"
        >
          <ListPlus aria-hidden className="h-4 w-4" />הוספת {ids.length} לתור ההדפסה
        </button>
        {already ? (
          confirm ? (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await recordLabelPrintsAction(ids, 'already_labelled')
                  setConfirm(false)
                  setMsg(r.message ?? null)
                  if (r.ok) router.refresh()
                })
              }
              className="inline-flex h-11 items-center gap-2 rounded-full border border-forest bg-forest px-4 text-sm font-bold text-cream disabled:opacity-60"
            >
              {pending ? 'רושם…' : `לאשר: ל-${ids.length} הפריטים כבר יש תווית עם המחיר הנוכחי`}
            </button>
          ) : (
            <button type="button" onClick={() => setConfirm(true)} className="inline-flex h-11 items-center gap-2 rounded-full border border-line px-4 text-sm text-muted hover:bg-sunken">
              <Check aria-hidden className="h-4 w-4" />כבר יש להם תווית
            </button>
          )
        ) : null}
      </div>
      {msg ? <p role="status" dir="auto" className="text-sm text-ink">{msg}</p> : null}
    </div>
  )
}

/** The label format chosen on this computer, kept for next time (a cookie the labels page reads). */
export function RememberFormat({ format }: { format: 'sheet' | 'roll' }) {
  useEffect(() => {
    document.cookie = `jas-label-format=${format}; path=/shop; max-age=31536000; samesite=lax`
  }, [format])
  return null
}
