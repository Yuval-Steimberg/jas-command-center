'use client'

import { useFormState, useFormStatus } from 'react-dom'
import { cn } from '@/lib/cn'
import { ORDER_NEXT, orderStatusHe } from '@/lib/portal/website-he'
import { setOrderStatusHe, type OrderState } from './actions'

function Submit() {
  const { pending } = useFormStatus()
  return <button disabled={pending} className="inline-flex h-11 items-center justify-center rounded-full bg-forest px-5 text-sm font-bold text-cream hover:bg-forest/90 disabled:opacity-60">{pending ? 'שומר…' : 'עדכון'}</button>
}

export function OrderStatusFormHe({ id, orderNumber, status }: { id: number; orderNumber: string; status: string }) {
  const [state, action] = useFormState<OrderState, FormData>(setOrderStatusHe, {})
  const options = ORDER_NEXT[status]
  if (!options) return <p className="text-sm text-muted">{status === 'pending' ? 'עוד לא שולמה. כשהתשלום יעבור היא תופיע כ"שולם".' : 'הזמנה שבוטלה לא משתנה מכאן.'}</p>
  return (
    <form action={action} onSubmit={(e) => { const to = String(new FormData(e.currentTarget).get('to')); if (!window.confirm(`לעדכן את הזמנה ${orderNumber} ל"${orderStatusHe(to)}"?`)) e.preventDefault() }} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="from" value={status} />
      <input type="hidden" name="orderNumber" value={orderNumber} />
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm text-muted">מעבירים ל
          <select name="to" defaultValue={options[0]} className="h-11 rounded-md border border-line bg-surface px-3 text-base text-ink">
            {options.map((o) => <option key={o} value={o}>{orderStatusHe(o)}</option>)}
          </select>
        </label>
        <Submit />
      </div>
      {state.message ? <p role="status" className={cn('text-sm', state.ok ? 'text-ok' : 'text-bad')}>{state.message}</p> : null}
    </form>
  )
}
