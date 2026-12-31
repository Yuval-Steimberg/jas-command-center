'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useFormState, useFormStatus } from 'react-dom'
import { MessageCircle, X } from 'lucide-react'
import { closeWantedAction, createWantedAction, recordOfferAction, renewWantedAction } from '@/app/shop/wanted/actions'
import { Outcome } from '@/app/(app)/inventory/forms'
import { ITEM_CATEGORIES } from '@/lib/inventory/categories'
import { CLOSE_REASONS, CLOSE_REASON_HE, COLOUR_CHOICES, DEFAULT_WANTED_DAYS, WANTED_DAYS } from '@/lib/wanted/model'
import type { ActionState } from '@/lib/ops/act'

const field = 'h-12 w-full rounded-md border border-line bg-surface px-3 text-base'
const label = 'flex min-w-0 flex-col gap-1 text-sm text-muted'

function Save({ text, busy }: { text: string; busy: string }) {
  const { pending } = useFormStatus()
  return (
    <button type="submit" disabled={pending} className="inline-flex h-12 items-center justify-center rounded-full bg-forest px-6 text-base font-semibold text-cream hover:bg-forest/90 disabled:opacity-60">
      {pending ? busy : text}
    </button>
  )
}

/**
 * The new-request form. The consent tick is the customer's agreement to get a
 * WhatsApp from us about this request; the server refuses a request without it.
 */
export function WantedForm() {
  const [state, run] = useFormState<ActionState, FormData>(createWantedAction, {})
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (state.ok) ref.current?.reset()
  }, [state])
  return (
    <form ref={ref} action={run} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>שם הלקוח/ה<input name="name" required autoComplete="off" className={field} /></label>
        <label className={label}>נייד (לוואטסאפ)<input name="phone" required inputMode="tel" dir="ltr" placeholder="050-1234567" autoComplete="off" className={field} /></label>
      </div>
      <label className={label}>מה מחפשים<input name="what" required maxLength={300} placeholder="למשל: שידה ירוקה עם מגירות" className={field} /></label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={label}>קטגוריה
          <select name="category" defaultValue="" className={field}>
            <option value="">לפי המילים</option>
            {ITEM_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className={label}>צבע
          <select name="colour" defaultValue="" className={field}>
            <option value="">כל צבע</option>
            {COLOUR_CHOICES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className={label}>עד מחיר (₪)<input name="maxPrice" inputMode="decimal" dir="ltr" placeholder="לא חובה" className={field} /></label>
      </div>
      <label className={label}>הערות<input name="notes" maxLength={1000} placeholder="מידות, חומר, מתי צריך" className={field} /></label>
      <fieldset className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <legend className="mb-1">לשמור את הבקשה</legend>
        {WANTED_DAYS.map((d) => (
          <label key={d} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-4 text-ink has-[:checked]:border-forest has-[:checked]:bg-sage-soft">
            <input type="radio" name="days" value={d} defaultChecked={d === DEFAULT_WANTED_DAYS} className="h-4 w-4 accent-forest" />{d} יום
          </label>
        ))}
      </fieldset>
      <label className="flex items-start gap-3 rounded-lg border border-line bg-sunken/60 p-3 text-sm text-ink">
        <input type="checkbox" name="consent" value="yes" required className="mt-0.5 h-6 w-6 shrink-0 accent-forest" />
        <span>הלקוח/ה הסכים/ה שנשלח הודעת וואטסאפ כשיגיע פריט מתאים. אפשר לבקש להפסיק בכל רגע.</span>
      </label>
      <div><Save text="שמירת הבקשה" busy="שומר…" /></div>
      <Outcome state={state} />
    </form>
  )
}

/**
 * Send = open WhatsApp with the message filled in (from the seller's own phone)
 * and record that this item was offered. The link opens from the tap itself
 * (iOS blocks a window opened after an await); the record goes in the
 * background. "Not a fit" records it without a message.
 */
export function OfferButtons({ wantedId, itemId, link }: { wantedId: string; itemId: string; link: string | null }) {
  const [pending, start] = useTransition()
  const [done, setDone] = useState<ActionState | null>(null)
  const record = (kind: 'sent' | 'dismissed') => start(async () => setDone(await recordOfferAction(wantedId, itemId, kind)))
  if (done?.ok) return <p role="status" className="text-sm text-ok">{done.message}</p>
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-2">
        {link ? (
          <a href={link} target="_blank" rel="noopener noreferrer" onClick={() => record('sent')} className="inline-flex h-11 items-center gap-2 rounded-full bg-forest px-4 text-sm font-semibold text-cream hover:bg-forest/90">
            <MessageCircle aria-hidden className="h-4 w-4" />שליחה בוואטסאפ
          </a>
        ) : (
          <span className="text-sm text-warn">אין נייד תקין בכרטיס הלקוח/ה.</span>
        )}
        <button type="button" disabled={pending} onClick={() => record('dismissed')} className="inline-flex h-11 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-medium text-ink hover:bg-sunken disabled:opacity-60">
          <X aria-hidden className="h-4 w-4" />לא מתאים
        </button>
      </div>
      {done && !done.ok ? <p role="alert" className="text-sm text-bad">{done.message}</p> : null}
    </div>
  )
}

export function CloseWanted({ id, updatedAt }: { id: string; updatedAt: string }) {
  const [state, run] = useFormState<ActionState, FormData>(closeWantedAction, {})
  return (
    <form action={run} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="updatedAt" value={updatedAt} />
      <div className="flex flex-wrap items-center gap-2">
        <select name="reason" defaultValue="" required aria-label="למה נסגרת" className="h-11 rounded-md border border-line bg-surface px-3 text-sm">
          <option value="" disabled>למה לסגור…</option>
          {CLOSE_REASONS.map((r) => <option key={r} value={r}>{CLOSE_REASON_HE[r]}</option>)}
        </select>
        <SmallSubmit text="סגירת הבקשה" />
      </div>
      <Outcome state={state} />
    </form>
  )
}

export function RenewWanted({ id, updatedAt }: { id: string; updatedAt: string }) {
  const [state, run] = useFormState<ActionState, FormData>(renewWantedAction, {})
  return (
    <form action={run} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="updatedAt" value={updatedAt} />
      <input type="hidden" name="days" value={DEFAULT_WANTED_DAYS} />
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" name="consent" value="yes" required className="h-5 w-5 accent-forest" />הלקוח/ה הסכים/ה שוב
      </label>
      <div><SmallSubmit text={`חידוש ל-${DEFAULT_WANTED_DAYS} יום`} /></div>
      <Outcome state={state} />
    </form>
  )
}

function SmallSubmit({ text }: { text: string }) {
  const { pending } = useFormStatus()
  return <button type="submit" disabled={pending} className="inline-flex h-11 items-center rounded-full border border-line px-4 text-sm font-medium text-ink hover:bg-sunken disabled:opacity-60">{pending ? 'שומר…' : text}</button>
}

/** The form behind a disclosure that stays open after a save (a server re-render must not close it on the success message). */
export function NewWanted({ startOpen }: { startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen)
  return (
    <details open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)} className="rounded-lg border border-line bg-surface p-3 [&_summary]:cursor-pointer">
      <summary className="min-h-11 py-2 text-base font-semibold text-ink">בקשה חדשה</summary>
      <div className="pt-2"><WantedForm /></div>
    </details>
  )
}
