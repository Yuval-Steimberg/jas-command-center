'use client'

import { useEffect, useRef } from 'react'
import { useFormState, useFormStatus } from 'react-dom'
import { cn } from '@/lib/cn'
import type { HeState } from '@/lib/portal/he-messages'

type Action = (prev: HeState, form: FormData) => Promise<HeState>

function Submit({ label, busy, tone, name, value }: { label: string; busy: string; tone: 'primary' | 'quiet' | 'bad'; name?: string; value?: string }) {
  const { pending } = useFormStatus()
  return (
    <button
      name={name}
      value={value}
      disabled={pending}
      className={cn(
        'inline-flex h-11 items-center justify-center rounded-full px-5 text-sm font-bold disabled:opacity-60',
        tone === 'primary' ? 'bg-forest text-cream hover:bg-forest/90' : tone === 'bad' ? 'border border-bad/40 bg-surface text-bad hover:bg-bad/5' : 'border border-line bg-surface text-ink hover:bg-sunken',
      )}
    >
      {pending ? busy : label}
    </button>
  )
}

export function Outcome({ state }: { state: HeState }) {
  if (!state.message) return null
  return (
    <p role="status" dir="auto" className={cn('text-sm', state.ok ? 'text-ok' : 'text-bad')}>
      {state.message}
      {state.url ? <> <a href={state.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">לצפייה</a></> : null}
    </p>
  )
}

/**
 * One Hebrew form over one server action: fields, a button, and the answer
 * under it. `confirm` asks first (anything that deletes or sends). `reset`
 * empties the form after a success, for the next entry.
 */
export function HeForm({ action, hidden = {}, label, busy = 'שומר…', tone = 'primary', confirm, reset, className, children }: {
  action: Action
  hidden?: Record<string, string | number>
  label: string
  busy?: string
  tone?: 'primary' | 'quiet' | 'bad'
  confirm?: string
  reset?: boolean
  className?: string
  children?: React.ReactNode
}) {
  const [state, run] = useFormState<HeState, FormData>(action, {})
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (reset && state.ok) ref.current?.reset()
  }, [reset, state.ok, state.at])
  return (
    <form ref={ref} action={run} onSubmit={confirm ? (e) => { if (!window.confirm(confirm)) e.preventDefault() } : undefined} className={cn('flex flex-col gap-3', className)}>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <div><Submit label={label} busy={busy} tone={tone} /></div>
      <Outcome state={state} />
    </form>
  )
}

/** Several one-tap choices on one record (attendance): each button sends its own `op`. */
export function HeOpButtons({ action, hidden, ops }: { action: Action; hidden: Record<string, string | number>; ops: { op: string; label: string; tone?: 'primary' | 'quiet' | 'bad' }[] }) {
  const [state, run] = useFormState<HeState, FormData>(action, {})
  return (
    <form action={run} className="flex flex-col gap-1.5">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <div className="flex flex-wrap gap-2">{ops.map((o) => <Submit key={o.op} name="op" value={o.op} label={o.label} busy="…" tone={o.tone ?? 'quiet'} />)}</div>
      <Outcome state={state} />
    </form>
  )
}

/** Tick or untick every `name` checkbox in the same form. */
export function SelectAllHe({ name }: { name: string }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <label className="inline-flex min-h-11 items-center gap-2 text-sm text-muted">
      <input ref={ref} type="checkbox" className="size-5" onChange={(e) => {
        const form = ref.current?.form
        if (!form) return
        for (const el of Array.from(form.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][name="${name}"]`))) el.checked = e.target.checked
      }} />
      סימון הכול
    </label>
  )
}

export function FieldHe({ label, hint, wide, children }: { label: string; hint?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={cn('flex flex-col gap-1', wide && 'sm:col-span-2')}>
      <span className="text-sm font-medium text-ink">{label}</span>
      {children}
      {hint ? <span className="text-sm text-muted">{hint}</span> : null}
    </label>
  )
}

export { Submit as HeSubmit }
