'use client'

import { useFormState, useFormStatus } from 'react-dom'
import { cn } from '@/lib/cn'
import { setHandledHe, type MessageState } from './actions'

function Submit({ handled }: { handled: boolean }) {
  const { pending } = useFormStatus()
  return (
    <button disabled={pending} className={cn('inline-flex h-11 items-center justify-center rounded-full px-5 text-sm font-bold disabled:opacity-60', handled ? 'border border-line bg-surface text-ink hover:bg-sunken' : 'bg-forest text-cream hover:bg-forest/90')}>
      {pending ? 'שומר…' : handled ? 'החזרה לפתוחות' : 'סימון כטופל'}
    </button>
  )
}

export function HandledFormHe({ id, kind, handled }: { id: number; kind: string; handled: boolean }) {
  const [state, action] = useFormState<MessageState, FormData>(setHandledHe, {})
  return (
    <form action={action} className="flex flex-col gap-1">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="handled" value={String(!handled)} />
      <div><Submit handled={handled} /></div>
      {state.message ? <p role="status" className={cn('text-sm', state.ok ? 'text-ok' : 'text-bad')}>{state.message}</p> : null}
    </form>
  )
}
