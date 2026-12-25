'use client'

import { useEffect, useMemo, useState } from 'react'
import { useFormState, useFormStatus } from 'react-dom'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { HeState } from '@/lib/portal/he-messages'
import { LIMITS, numbersIn, weekLabel, type WeeklyRecord } from '@/lib/weekly/model'
import { Outcome } from './he-form'
import { WEEKLY_DRAFT_KEY } from './weekly-recorder'

type Action = (prev: HeState, form: FormData) => Promise<HeState>

const box = 'h-11 rounded-md border border-line bg-surface px-3 text-base text-ink'
const field = `${box} w-full`
const area = 'w-full rounded-md border border-line bg-surface p-3 text-base leading-relaxed text-ink'
const iconBtn = 'inline-flex size-11 items-center justify-center rounded-full text-muted hover:bg-sunken hover:text-ink disabled:opacity-30'

function Submit({ intent, label, busy, tone }: { intent: 'save' | 'publish'; label: string; busy: string; tone: 'primary' | 'quiet' }) {
  const { pending } = useFormStatus()
  return (
    <button
      name="intent"
      value={intent}
      disabled={pending}
      className={cn(
        'inline-flex h-12 items-center justify-center rounded-full px-6 text-base font-bold disabled:opacity-60',
        tone === 'primary' ? 'bg-brand text-forest hover:bg-brand-pressed' : 'border border-line bg-surface text-ink hover:bg-sunken',
      )}
    >
      {pending ? busy : label}
    </button>
  )
}

type Section = { key: number; heading: string; items: string }
type Figure = { key: number; label: string; value: string }

/**
 * The draft as editable fields: title, opening, topics (one line per row),
 * figures. A figure whose number was never said is marked, and publishing
 * it needs a tick that it was checked. Saving never publishes.
 */
export function WeeklyEditor({ record, weeks, action, fresh }: { record: WeeklyRecord; weeks: string[]; action: Action; fresh: boolean }) {
  const [state, run] = useFormState<HeState, FormData>(action, {})
  const [sections, setSections] = useState<Section[]>(() => record.report.sections.map((s, i) => ({ key: i, heading: s.heading, items: s.items.join('\n') })))
  const [figures, setFigures] = useState<Figure[]>(() => record.report.figures.map((f, i) => ({ key: i, label: f.label, value: f.value })))
  const [nextKey, setNextKey] = useState(100)

  // The recording became this draft: the copy kept on the device is no longer needed.
  useEffect(() => {
    if (fresh) {
      try {
        localStorage.removeItem(WEEKLY_DRAFT_KEY)
      } catch {}
    }
  }, [fresh])

  // Same rule as publishing (ungroundedFigures): a number in a figure that was never said is marked.
  const flagged = useMemo(() => {
    const said = new Set(numbersIn(record.transcript))
    return new Set(figures.flatMap((f, i) => (f.value.trim() && numbersIn(f.value).some((n) => !said.has(n)) ? [i] : [])))
  }, [figures, record.transcript])

  const weekOptions = weeks.includes(record.weekStart) ? weeks : [record.weekStart, ...weeks]
  const move = <T,>(list: T[], i: number, d: -1 | 1) => {
    const j = i + d
    if (j < 0 || j >= list.length) return list
    const next = [...list]
    ;[next[i], next[j]] = [next[j]!, next[i]!]
    return next
  }
  const key = () => {
    setNextKey((k) => k + 1)
    return nextKey
  }

  return (
    <form action={run} className="flex flex-col gap-5">
      <input type="hidden" name="id" value={record.id} />
      <input type="hidden" name="updatedAt" value={record.updatedAt} />

      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink">כותרת</span>
          <input name="title" defaultValue={record.report.title} maxLength={LIMITS.title} required className={field} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink">שבוע</span>
          <select name="weekStart" defaultValue={record.weekStart} className={field}>
            {weekOptions.map((w) => (
              <option key={w} value={w}>{weekLabel(w)}</option>
            ))}
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink">פתיחה (משפט או שניים)</span>
        <textarea name="headline" defaultValue={record.report.headline} maxLength={LIMITS.headline} rows={3} dir="auto" className={area} />
      </label>

      <fieldset className="flex min-w-0 flex-col gap-3">
        <legend className="mb-2 text-base font-bold text-forest">מספרים</legend>
        {figures.length ? null : <p className="text-sm text-muted">אין מספרים בסיכום. אפשר להוסיף.</p>}
        {figures.map((f, i) => (
          <div key={f.key} className={cn('flex flex-col gap-2 rounded-lg border p-3', flagged.has(i) ? 'border-warn/50 bg-warn/5' : 'border-line bg-surface')}>
            <div className="flex items-center gap-2">
              <input name={`f${i}.value`} value={f.value} onChange={(e) => setFigures(figures.map((x) => (x.key === f.key ? { ...x, value: e.target.value } : x)))} maxLength={LIMITS.value} placeholder="42" aria-label="המספר" className={cn(box, 'w-24 shrink-0 font-bold')} />
              <input name={`f${i}.label`} value={f.label} onChange={(e) => setFigures(figures.map((x) => (x.key === f.key ? { ...x, label: e.target.value } : x)))} maxLength={LIMITS.label} placeholder="פריטים שנמכרו" aria-label="מה המספר אומר" className={cn(box, 'min-w-0 flex-1')} />
              <button type="button" onClick={() => setFigures(figures.filter((x) => x.key !== f.key))} aria-label="מחיקת המספר" className={iconBtn}>
                <Trash2 aria-hidden className="size-5" />
              </button>
            </div>
            {flagged.has(i) ? <p className="text-sm text-warn">המספר הזה לא נמצא במה שנאמר בהקלטה. כדאי לבדוק אותו.</p> : null}
          </div>
        ))}
        {figures.length < LIMITS.figures ? (
          <button type="button" onClick={() => setFigures([...figures, { key: key(), label: '', value: '' }])} className="inline-flex h-11 w-fit items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-sunken">
            <Plus aria-hidden className="size-4" /> הוספת מספר
          </button>
        ) : null}
      </fieldset>

      <fieldset className="flex min-w-0 flex-col gap-3">
        <legend className="mb-2 text-base font-bold text-forest">נושאים</legend>
        <p className="-mt-1 text-sm text-muted">כל שורה בתיבה היא שורה בסיכום. נושא שמרוקנים נמחק.</p>
        {sections.map((s, i) => (
          <div key={s.key} className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3">
            <div className="flex items-center gap-1">
              <input name={`s${i}.heading`} value={s.heading} onChange={(e) => setSections(sections.map((x) => (x.key === s.key ? { ...x, heading: e.target.value } : x)))} maxLength={LIMITS.heading} placeholder="כותרת הנושא" aria-label="כותרת הנושא" className={cn(box, 'min-w-0 flex-1 font-bold')} />
              <button type="button" onClick={() => setSections(move(sections, i, -1))} disabled={i === 0} aria-label="למעלה" className={iconBtn}>
                <ArrowUp aria-hidden className="size-5" />
              </button>
              <button type="button" onClick={() => setSections(move(sections, i, 1))} disabled={i === sections.length - 1} aria-label="למטה" className={iconBtn}>
                <ArrowDown aria-hidden className="size-5" />
              </button>
              <button type="button" onClick={() => setSections(sections.filter((x) => x.key !== s.key))} aria-label="מחיקת הנושא" className={iconBtn}>
                <Trash2 aria-hidden className="size-5" />
              </button>
            </div>
            <textarea name={`s${i}.items`} value={s.items} onChange={(e) => setSections(sections.map((x) => (x.key === s.key ? { ...x, items: e.target.value } : x)))} rows={Math.max(3, s.items.split('\n').length + 1)} dir="auto" aria-label="השורות בנושא" className={area} />
          </div>
        ))}
        {sections.length < LIMITS.sections ? (
          <button type="button" onClick={() => setSections([...sections, { key: key(), heading: '', items: '' }])} className="inline-flex h-11 w-fit items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-sunken">
            <Plus aria-hidden className="size-4" /> הוספת נושא
          </button>
        ) : null}
      </fieldset>

      {flagged.size ? (
        <label className="flex items-start gap-3 rounded-lg border border-warn/40 bg-warn/5 p-3 text-sm text-ink">
          <input type="checkbox" name="figuresChecked" className="mt-0.5 size-5 shrink-0" />
          <span>בדקתי, והמספרים המסומנים נכונים (אפשר לפרסם אותם).</span>
        </label>
      ) : null}

      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 border-t border-line bg-ground/95 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:pb-0">
        <Submit intent="publish" label={record.status === 'published' ? 'שמירה ועדכון לצוות' : 'פרסום לצוות'} busy="מפרסם…" tone="primary" />
        {/* A published summary has no private draft: every save is what the team sees, so it goes through the publish checks. */}
        {record.status === 'published' ? null : <Submit intent="save" label="שמירת טיוטה" busy="שומר…" tone="quiet" />}
      </div>
      <Outcome state={state} />
    </form>
  )
}
