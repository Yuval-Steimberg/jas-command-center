'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useFormState } from 'react-dom'
import { Undo2 } from 'lucide-react'
import { shopReturnAction } from '@/app/(app)/sales/actions'
import { Outcome } from '@/app/(app)/inventory/forms'
import { Submit, input } from '@/app/(app)/website/forms'
import { METHOD_LABEL_HE } from '@/components/sales/copy'
import { Thumb } from '@/components/shop/bits'
import { formatAgorot } from '@/lib/money'
import { OTHER_REASON, RETURN_REASONS_HE } from '@/lib/sales/returns'
import { PAYMENT_METHODS, type PaymentMethod } from '@/lib/sales/model'
import type { ActionState } from '@/lib/ops/act'
import type { ReturnCandidate } from '@/lib/sales/views'

const chip = 'inline-flex min-h-11 cursor-pointer items-center rounded-full border border-line px-4 text-sm has-[:checked]:border-forest has-[:checked]:bg-sage-soft has-[:checked]:font-semibold has-[:checked]:text-forest'

/**
 * One sold item and, behind "החזרה", the whole return on one form: how many,
 * why, and how the money goes back. The refund shown is the server's own
 * figure for that many units (`refundTable`), so the screen and the record agree.
 */
function ReturnCard({ c, requestId, dayLabel, onDone }: { c: ReturnCandidate; requestId: string; dayLabel: string; onDone: (id: string) => void }) {
  const [state, run] = useFormState<ActionState, FormData>(shopReturnAction, {})
  const [open, setOpen] = useState(false)
  const [units, setUnits] = useState(c.sale?.kept ?? 1)
  const [reason, setReason] = useState<string>('')
  const done = state.ok === true
  const owed = c.sale ? c.sale.refunds[Math.max(0, Math.min(units, c.sale.kept) - 1)] ?? 0 : 0
  const web = !c.sale && c.item.soldChannel === 'website'
  // Grow refund for this many units: null in the list = possible; a string = why not; no list = not offered here.
  const growFor = c.sale?.grow ? c.sale.grow[Math.max(0, Math.min(units, c.sale.kept) - 1)] : undefined
  const growOk = growFor === null
  const growWhyNot = typeof growFor === 'string' ? growFor : null
  const [picked, setPicked] = useState<string | null>(null)
  // Default: Grow when it can refund, else the way it was paid. A Grow pick that stops being possible (another count) falls back.
  const refundChoice = picked && (picked !== 'grow' || growOk) ? picked : growOk ? 'grow' : c.sale?.method ?? 'cash'

  return (
    <li className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-3">
      <div className="flex items-center gap-3">
        <Thumb src={c.item.photoUrl} />
        <div className="min-w-0 flex-1">
          <Link href={`/shop/items/${c.item.id}`} dir="auto" className="block truncate font-semibold text-ink underline-offset-2 hover:underline">{c.item.title}</Link>
          <p className="text-sm text-muted">
            <span dir="ltr" className="font-mono">{c.item.sku}</span>
            {' · '}
            {c.sale ? <>מכירה <Link href={`/shop/sales/${c.sale.id}`} dir="ltr" className="whitespace-nowrap underline-offset-2 hover:underline">{c.sale.number}</Link> · {dayLabel}{c.sale.kept > 1 ? ` · ${c.sale.kept} יח׳ אצל הלקוח/ה` : ''}</> : web ? <>נמכר באתר{c.item.websiteOrderNumber ? <> · הזמנה <span dir="ltr">{c.item.websiteOrderNumber}</span></> : null}</> : <>נמכר{dayLabel ? ` · ${dayLabel}` : ''}</>}
          </p>
        </div>
        {!open && !done ? (
          <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-forest px-4 text-sm font-semibold text-forest hover:bg-sage-soft">
            <Undo2 aria-hidden className="h-4 w-4" />החזרה
          </button>
        ) : null}
      </div>

      {open && !done ? (
        <form
          action={run}
          onSubmit={(e) => {
            const viaGrow = refundChoice === 'grow'
            const money = c.sale && owed > 0 ? (viaGrow ? `\nGrow יזכה ${formatAgorot(owed)} לכרטיס של הלקוח/ה.` : `\nלהחזיר ללקוח/ה ${formatAgorot(owed)}.`) : ''
            if (!window.confirm(`להחזיר את "${c.item.title}" למלאי?${money}`)) e.preventDefault()
            // The answer arrives with the refreshed list, which no longer has this item: keep the card so it can show it.
            else onDone(c.item.id)
          }}
          className="flex flex-col gap-4 border-t border-line/70 pt-3"
        >
          <input type="hidden" name="itemId" value={c.item.id} />
          <input type="hidden" name="version" value={c.item.version} />
          <input type="hidden" name="channel" value={c.item.soldChannel ?? ''} />
          {c.sale ? (
            <>
              <input type="hidden" name="lineId" value={c.sale.lineId} />
              <input type="hidden" name="returned" value={c.sale.returned} />
              <input type="hidden" name="requestId" value={requestId} />
            </>
          ) : null}

          {c.sale && c.sale.kept > 1 ? (
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">כמה יחידות חזרו</span>
              <select name="units" value={units} onChange={(e) => setUnits(Number(e.target.value))} className={`${input} h-11 text-base sm:w-40`}>
                {Array.from({ length: c.sale.kept }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          ) : <input type="hidden" name="units" value={1} />}

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm text-muted">למה הפריט חזר</legend>
            <div className="flex flex-wrap gap-2">
              {[...RETURN_REASONS_HE, OTHER_REASON].map((r) => (
                <label key={r} className={chip}>
                  <input type="radio" name="reasonChoice" value={r} checked={reason === r} onChange={() => setReason(r)} className="sr-only" />{r}
                </label>
              ))}
            </div>
            {reason ? <input name="reasonNote" dir="auto" maxLength={400} required={reason === OTHER_REASON} minLength={reason === OTHER_REASON ? 3 : undefined} placeholder={reason === OTHER_REASON ? 'כתבו במילים למה' : 'פירוט (לא חובה)'} aria-label="פירוט הסיבה" className={`${input} h-11 text-base`} /> : null}
          </fieldset>

          {c.sale ? (
            owed > 0 ? (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-sm text-muted">להחזיר ללקוח/ה <span className="num font-bold text-ink">{formatAgorot(owed)}</span></legend>
                <div className="flex flex-wrap gap-2">
                  {growOk ? (
                    <label className={chip}>
                      <input type="radio" name="refund" value="grow" checked={refundChoice === 'grow'} onChange={() => setPicked('grow')} className="sr-only" />זיכוי לכרטיס דרך Grow
                    </label>
                  ) : null}
                  {refundMethods(c.sale.method).map((m) => (
                    <label key={m} className={chip}>
                      <input type="radio" name="refund" value={m} checked={refundChoice === m} onChange={() => setPicked(m)} className="sr-only" />{METHOD_LABEL_HE[m]}
                    </label>
                  ))}
                  <label className={chip}><input type="radio" name="refund" value="none" checked={refundChoice === 'none'} onChange={() => setPicked('none')} className="sr-only" />בלי החזר כספי</label>
                </div>
                <p className="text-xs text-muted">
                  {growOk
                    ? 'זיכוי דרך Grow מחזיר את הכסף לכרטיס מיד, ונרשם במכירה רק אחרי ש-Grow אישר. בכל דרך אחרת כאן רק רושמים: את הכסף עצמו מחזירים בקופה או במסוף.'
                    : 'כאן רק רושמים את ההחזר. את הכסף עצמו מחזירים בקופה, במסוף האשראי או ב-Grow.'}
                  {growWhyNot ? ` ${growWhyNot}` : ''}
                </p>
              </fieldset>
            ) : (
              <>
                <input type="hidden" name="refund" value="none" />
                <p className="text-sm text-muted">אין כסף להחזיר: לא שולם על המכירה יותר ממה שנשאר בה.</p>
              </>
            )
          ) : (
            <p className="text-sm text-muted">{web ? 'הפריט נמכר באתר: את הזיכוי ללקוח/ה עושים ב-Grow.' : 'הפריט לא נמכר דרך הקופה כאן, אז אין מכירה לעדכן. אם הלקוח/ה שילם/ה, מחזירים את הכסף בקופה או ב-Grow.'}</p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Submit label="החזרה למלאי" busy="שומר…" tone="strong" />
            <button type="button" onClick={() => setOpen(false)} className="h-10 rounded-full px-4 text-sm text-muted hover:bg-sunken">ביטול</button>
          </div>
          <Outcome state={state} />
        </form>
      ) : null}

      {done ? <Outcome state={state} /> : null}
    </li>
  )
}

export interface ReturnRow { c: ReturnCandidate; requestId: string; dayLabel: string }

/**
 * The list. A card that was just submitted stays on screen with its answer (the
 * refund to hand back) even though the refreshed list no longer includes it.
 */
export function ReturnList({ rows, empty }: { rows: ReturnRow[]; empty: string | null }) {
  const [kept, setKept] = useState<Record<string, ReturnRow>>({})
  const [done, setDone] = useState<string[]>([])
  const [onDone] = useState(() => (id: string) => setDone((d) => (d.includes(id) ? d : [...d, id])))
  useEffect(() => {
    setKept((k) => {
      const next = { ...k }
      for (const r of rows) next[r.c.item.id] = r
      return next
    })
  }, [rows])
  const ids = rows.map((r) => r.c.item.id)
  const shown = [...done.filter((id) => !ids.includes(id) && kept[id]).map((id) => kept[id]!), ...rows]
  if (!shown.length) return empty ? <p className="text-sm text-muted">{empty}</p> : null
  return (
    <ul className="flex flex-col gap-3">
      {shown.map((r) => <ReturnCard key={r.c.item.id} {...r} onDone={onDone} />)}
    </ul>
  )
}

/** The way it was paid first, then the rest; a Grow payment link is refunded in Grow, never offered as a "way". */
function refundMethods(first: PaymentMethod): PaymentMethod[] {
  return [first, ...PAYMENT_METHODS.filter((m) => m !== first && m !== 'grow_link')]
}
