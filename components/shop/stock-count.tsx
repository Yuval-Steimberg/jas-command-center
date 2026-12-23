'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { STATUS_LABEL_HE } from '@/lib/inventory/model'
import { beep, isScanBurst } from '@/lib/inventory/scan-input'
import { classifyCountScan, countResult, expectedIn, type CountItem, type ScanOutcome } from '@/lib/inventory/stock-count'
import type { ItemStatus } from '@/lib/ops/types'

/** The count in progress lives on this device, so a reload or a closed tab does not lose a half-walked shop. */
const KEY = 'jas-stock-count'
interface Saved {
  locationId: string | null
  ids: string[]
  startedAt: string
}
const read = (): Saved | null => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null
    return s && Array.isArray(s.ids) ? s : null
  } catch {
    return null
  }
}
const save = (s: Saved | null) => {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s))
    else localStorage.removeItem(KEY)
  } catch {
    // Private mode: the count works, it just does not survive a reload.
  }
}

const NOTE: Record<ScanOutcome['kind'], (o: ScanOutcome) => string> = {
  found: (o) => `נספר: ${'item' in o ? `${o.item.sku} ${o.item.title}` : ''}`,
  again: (o) => `כבר נספר: ${'item' in o ? o.item.sku : ''}`,
  elsewhere: (o) => `${'item' in o ? o.item.sku : ''} רשום במקום אחר. נספר ומופיע ב״לא במקום״.`,
  not_on_floor: (o) => ('item' in o ? `${o.item.sku} רשום כ״${STATUS_LABEL_HE[o.item.status as ItemStatus] ?? o.item.status}״ ובכל זאת יש לו תווית כאן.` : ''),
  unknown: (o) => `הקוד ${'code' in o ? o.code : ''} לא נמצא במערכת.`,
}

export function StockCount({ items, locations }: { items: CountItem[]; locations: { id: string; name: string }[] }) {
  const [state, setState] = useState<Saved | null>(null)
  const [q, setQ] = useState('')
  const [last, setLast] = useState<ScanOutcome | null>(null)
  const keyTimes = useRef<number[]>([])
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => setState(read()), [])

  const update = (s: Saved | null) => {
    setState(s)
    save(s)
  }
  const expectedIds = useMemo(() => new Set(expectedIn(items, state?.locationId ?? null).map((i) => i.id)), [items, state?.locationId])
  const result = useMemo(() => (state ? countResult(items, state.locationId, state.ids) : null), [items, state])

  const scan = (raw: string) => {
    if (!state || !raw.trim()) return
    const o = classifyCountScan(raw, items, expectedIds, state.ids)
    setLast(o)
    beep(o.kind === 'found' || o.kind === 'again')
    if (o.kind === 'found' || o.kind === 'elsewhere' || o.kind === 'not_on_floor') update({ ...state, ids: [...state.ids, o.item.id] })
  }

  // A scanner with nothing focused (the person put the phone down, tapped elsewhere): still counts.
  useEffect(() => {
    if (!state) return
    let buf = ''
    let times: number[] = []
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      if (e.key === 'Enter') {
        if (isScanBurst(buf, times)) scan(buf)
        buf = ''
        times = []
      } else if (e.key.length === 1) {
        buf += e.key
        times.push(e.timeStamp)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!state) {
    return <Start locations={locations} items={items} onStart={(locationId) => update({ locationId, ids: [], startedAt: new Date().toISOString() })} />
  }
  const place = state.locationId ? locations.find((l) => l.id === state.locationId)?.name ?? 'מקום שנמחק' : 'כל המקומות'
  const r = result!
  const ok = last && (last.kind === 'found' || last.kind === 'again')
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-line bg-surface p-4">
        <p className="text-sm text-muted">סופרים: <span className="font-semibold text-ink">{place}</span></p>
        <p className="text-2xl font-extrabold text-ink" dir="rtl">{r.found.length} <span className="text-base font-medium text-muted">מתוך {r.found.length + r.missing.length}</span></p>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          scan(q)
          setQ('')
          keyTimes.current = []
          input.current?.focus()
        }}
        className="flex gap-2"
      >
        <input
          ref={input}
          autoFocus
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            keyTimes.current.push(performance.now())
          }}
          placeholder="סורקים או מקלידים קוד"
          aria-label="קוד הפריט"
          dir="ltr"
          className="h-12 flex-1 rounded-md border border-line bg-surface px-3 text-base"
        />
        <button className="h-12 rounded-full border border-forest px-5 text-sm font-bold text-forest hover:bg-sage-soft">ספירה</button>
      </form>
      {last ? (
        <p role="status" dir="auto" className={`rounded-md px-3 py-2 text-sm font-medium ${ok ? 'bg-sage-soft text-forest' : 'bg-bad/10 text-bad'}`}>{NOTE[last.kind](last)}</p>
      ) : (
        <p className="text-xs text-muted">סורק USB או Bluetooth עובד ישר. ההתקדמות נשמרת במחשב הזה, גם אם סוגרים את הדף.</p>
      )}
      <List title="חסרים" note="רשומים כאן ועוד לא נסרקו. בסוף הספירה: לחפש, או לפתוח את הפריט ולעדכן (נמכר, הועבר…)." rows={r.missing} open />
      <List title="לא במקום" note="נסרקו כאן אבל רשומים במקום אחר: לעדכן את המיקום בדף הפריט." rows={r.elsewhere} open />
      <List title="רשומים כיצאו מהחנות" note="נסרקו, אבל רשומים כנמכרו או נמסרו. כדאי לבדוק: אולי מכירה שלא נמסרה, או תווית שנשארה." rows={r.notOnFloor} open status />
      <List title="נספרו" note="" rows={r.found} open={false} />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => state.ids.length && update({ ...state, ids: state.ids.slice(0, -1) })} className="inline-flex h-11 items-center rounded-full border border-line px-4 text-sm hover:bg-sunken">ביטול הסריקה האחרונה</button>
        <EndButton onEnd={() => { update(null); setLast(null) }} />
      </div>
    </div>
  )
}

function Start({ locations, items, onStart }: { locations: { id: string; name: string }[]; items: CountItem[]; onStart: (locationId: string | null) => void }) {
  const [loc, setLoc] = useState('')
  const n = expectedIn(items, loc || null).length
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted">מה סופרים</span>
        <select value={loc} onChange={(e) => setLoc(e.target.value)} className="h-11 rounded-md border border-line bg-surface px-3">
          <option value="">כל המקומות</option>
          {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </label>
      <p className="text-sm text-ink">{n} פריטים רשומים {loc ? 'במקום הזה' : 'בחנות ובמחסנים'}.</p>
      <button type="button" onClick={() => onStart(loc || null)} className="inline-flex h-12 items-center justify-center self-start rounded-full bg-forest px-6 text-sm font-bold text-cream">התחלת ספירה</button>
    </div>
  )
}

function EndButton({ onEnd }: { onEnd: () => void }) {
  const [sure, setSure] = useState(false)
  return sure ? (
    <button type="button" onClick={onEnd} className="inline-flex h-11 items-center rounded-full bg-forest px-4 text-sm font-bold text-cream">לאשר: לסיים ולמחוק את הספירה</button>
  ) : (
    <button type="button" onClick={() => setSure(true)} className="inline-flex h-11 items-center rounded-full border border-line px-4 text-sm text-muted hover:bg-sunken">סיום ספירה</button>
  )
}

function List({ title, note, rows, open, status = false }: { title: string; note: string; rows: CountItem[]; open: boolean; status?: boolean }) {
  if (!rows.length) return null
  return (
    <details open={open} className="rounded-lg border border-line bg-surface p-3">
      <summary className="cursor-pointer text-base font-bold text-ink">{title} · {rows.length}</summary>
      {note ? <p className="mt-1 text-sm text-muted">{note}</p> : null}
      <ul className="mt-2 divide-y divide-line">
        {rows.map((i) => (
          <li key={i.id}>
            <Link href={`/shop/items/${i.id}`} className="flex min-h-11 items-center gap-3 py-1.5 hover:bg-sunken">
              <span className="font-mono text-sm font-bold text-ink" dir="ltr">{i.sku}</span>
              <span className="flex-1 truncate text-sm text-ink" dir="auto">{i.title}</span>
              {status ? <span className="text-xs text-muted">{STATUS_LABEL_HE[i.status as ItemStatus] ?? i.status}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  )
}
