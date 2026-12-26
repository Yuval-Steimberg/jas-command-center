'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { useFormState, useFormStatus } from 'react-dom'
import { TrendingDown } from 'lucide-react'
import { dropPriceAction } from '@/app/(app)/inventory/actions'
import { Outcome } from '@/app/(app)/inventory/forms'
import { addToQueue } from '@/lib/inventory/label-queue'
import { formatAgorot } from '@/lib/money'
import type { ActionState } from '@/lib/ops/act'
import type { PriceDrop } from '@/lib/inventory/slow-movers'

function DropButton({ d }: { d: PriceDrop }) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      name="to"
      value={d.toMinor}
      disabled={pending}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line px-3 text-sm font-medium text-ink hover:bg-sunken disabled:opacity-60"
    >
      <span className="num font-bold" dir="ltr">{formatAgorot(d.toMinor)}</span>
      <span className="text-xs text-muted">(−{d.percent}%)</span>
    </button>
  )
}

/**
 * The row's price drops: one tap (and a confirm naming both prices) lowers the
 * asking price here and on the website. After it, the item joins this device's
 * label print queue, since the label on it now shows the old price.
 */
export function PriceDropButtons({ id, version, fromMinor, drops, title }: { id: string; version: number; fromMinor: number; drops: PriceDrop[]; title: string }) {
  const [state, run] = useFormState<ActionState, FormData>(dropPriceAction, {})
  useEffect(() => {
    if (state.ok) addToQueue(id)
  }, [state.ok, id])
  if (state.ok)
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Outcome state={state} />
        <Link href={`/shop/labels?ids=${id}`} className="text-sm font-medium text-forest underline underline-offset-2">הדפסת תווית חדשה</Link>
      </div>
    )
  return (
    <form
      action={run}
      onSubmit={(e) => {
        const to = Number((e.nativeEvent as SubmitEvent).submitter?.getAttribute('value'))
        if (!window.confirm(`להוריד את המחיר של "${title}" מ-${formatAgorot(fromMinor)} ל-${formatAgorot(to)}?\nהמחיר ישתנה גם באתר.`)) e.preventDefault()
      }}
      className="flex flex-col gap-2"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="from" value={fromMinor} />
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 text-sm text-muted"><TrendingDown aria-hidden className="h-4 w-4" />להוריד ל:</span>
        {drops.map((d) => <DropButton key={d.toMinor} d={d} />)}
      </div>
      <Outcome state={state} />
    </form>
  )
}
