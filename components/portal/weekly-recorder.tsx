'use client'

import { useEffect, useRef, useState } from 'react'
import { useFormState, useFormStatus } from 'react-dom'
import { Mic, Square } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { HeState } from '@/lib/portal/he-messages'
import { weekLabel } from '@/lib/weekly/model'
import { Outcome } from './he-form'

type Action = (prev: HeState, form: FormData) => Promise<HeState>

type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  start(): void
  stop(): void
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
}

function speechCtor(): (new () => Recognition) | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

/** Kept on this device until the summary is drafted, so a dropped connection or a closed tab never loses a recording. */
export const WEEKLY_DRAFT_KEY = 'jas-weekly-words'

function Submit() {
  const { pending } = useFormStatus()
  return (
    <button disabled={pending} className="inline-flex h-12 items-center justify-center rounded-full bg-brand px-6 text-base font-bold text-forest hover:bg-brand-pressed disabled:opacity-60">
      {pending ? 'Claude מסכם… (עד דקה)' : 'הכנת הסיכום'}
    </button>
  )
}

/**
 * Record (free browser speech, he-IL) or type what happened this week; the
 * words land in a box she can fix before anything is sent. Phones stop
 * listening after a pause, so while she has not pressed "עצירה" the
 * recogniser is started again by itself.
 */
export function WeeklyRecorder({ action, weeks }: { action: Action; weeks: string[] }) {
  const [state, run] = useFormState<HeState, FormData>(action, {})
  const [text, setText] = useState('')
  const [interim, setInterim] = useState('')
  const [supported, setSupported] = useState<boolean | null>(null)
  const [on, setOn] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rec = useRef<Recognition | null>(null)
  const wanted = useRef(false)

  useEffect(() => {
    setSupported(!!speechCtor())
    try {
      const saved = localStorage.getItem(WEEKLY_DRAFT_KEY)
      if (saved) setText(saved)
    } catch {}
    return () => {
      wanted.current = false
      rec.current?.stop()
    }
  }, [])

  useEffect(() => {
    try {
      if (text) localStorage.setItem(WEEKLY_DRAFT_KEY, text)
      else localStorage.removeItem(WEEKLY_DRAFT_KEY)
    } catch {}
  }, [text])

  const listen = () => {
    const Ctor = speechCtor()
    if (!Ctor) return
    const r = new Ctor()
    r.lang = 'he-IL'
    r.continuous = true
    r.interimResults = true
    r.onresult = (e) => {
      let live = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i]![0].transcript.trim()
        if (!t) continue
        if (e.results[i]!.isFinal) setText((prev) => (prev ? `${prev} ${t}` : t))
        else live += `${t} `
      }
      setInterim(live.trim())
    }
    r.onend = () => {
      setInterim('')
      if (wanted.current) {
        try {
          r.start()
          return
        } catch {}
      }
      setOn(false)
    }
    r.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return
      wanted.current = false
      setError(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'צריך לאשר לדפדפן גישה למיקרופון (ובאייפון: להפעיל את Siri והכתבה).' : 'ההקלטה נעצרה. מה שנאמר עד עכשיו נשמר, אפשר להמשיך.')
      setOn(false)
    }
    rec.current = r
    r.start()
  }

  const toggle = () => {
    if (on) {
      wanted.current = false
      rec.current?.stop()
      setOn(false)
      return
    }
    setError(null)
    wanted.current = true
    try {
      listen()
      setOn(true)
    } catch {
      wanted.current = false
      setError('לא הצלחנו להתחיל להקליט. אפשר לכתוב במקום.')
    }
  }

  const words = text.trim() ? text.trim().split(/\s+/).length : 0

  return (
    <form action={run} onSubmit={() => { wanted.current = false; rec.current?.stop() }} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink">איזה שבוע</span>
        <select name="weekStart" defaultValue={weeks[0]} className="h-11 w-full rounded-md border border-line bg-surface px-3 text-base text-ink sm:max-w-xs">
          {weeks.map((w, i) => (
            <option key={w} value={w}>
              {i === 0 ? 'השבוע' : i === 1 ? 'שבוע שעבר' : 'לפני'} · {weekLabel(w)}
            </option>
          ))}
        </select>
      </label>

      <div className="flex flex-col items-center gap-3 rounded-lg border border-line bg-surface p-5 text-center">
        {supported === false ? (
          <p className="text-sm text-muted">הדפדפן הזה לא מקליט דיבור. אפשר לכתוב בתיבה למטה, או לפתוח את הדף ב-Chrome או ב-Safari.</p>
        ) : (
          <>
            <button
              type="button"
              onClick={toggle}
              disabled={supported === null}
              aria-pressed={on}
              className={cn(
                'inline-flex size-24 items-center justify-center rounded-full shadow-lift transition-colors disabled:opacity-40',
                on ? 'bg-bad text-cream' : 'bg-forest text-cream hover:bg-forest/90',
              )}
            >
              {on ? <Square aria-hidden className="size-9" fill="currentColor" /> : <Mic aria-hidden className="size-10" strokeWidth={1.75} />}
              <span className="sr-only">{on ? 'עצירת ההקלטה' : 'התחלת הקלטה'}</span>
            </button>
            <p className={cn('text-base font-medium', on ? 'text-bad' : 'text-ink')}>{on ? 'מקליט… ספרו על השבוע, ולחצו כדי לעצור' : words ? 'לחצו כדי להמשיך להקליט' : 'לחצו והתחילו לספר על השבוע'}</p>
            {interim ? <p dir="auto" className="text-sm text-muted">{interim}</p> : null}
            {error ? <p role="alert" className="text-sm text-bad">{error}</p> : null}
          </>
        )}
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="flex items-center justify-between text-sm font-medium text-ink">
          <span>מה נאמר (אפשר לתקן או לכתוב)</span>
          <span className="text-xs font-normal text-muted">{words ? `${words} מילים` : ''}</span>
        </span>
        <textarea
          name="transcript"
          value={text}
          onChange={(e) => setText(e.target.value)}
          dir="auto"
          rows={9}
          placeholder="למשל: השבוע מכרנו בחנות 42 פריטים, סיימנו את האיסוף ברחוב הרצל, ותודה לדפנה על…"
          className="min-h-48 w-full rounded-md border border-line bg-surface p-3 text-base leading-relaxed text-ink"
        />
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <Submit />
        {text ? (
          <button type="button" onClick={() => { if (window.confirm('למחוק את כל מה שנאמר ולהתחיל מחדש?')) setText('') }} className="inline-flex h-11 items-center rounded-full px-4 text-sm text-muted hover:bg-sunken hover:text-ink">
            התחלה מחדש
          </button>
        ) : null}
      </div>
      <Outcome state={state} />
      <p className="text-sm text-muted">Claude יכין טיוטה מהמילים שלכם בלבד. הצוות לא רואה כלום עד שבודקים ולוחצים ״פרסום לצוות״.</p>
    </form>
  )
}
