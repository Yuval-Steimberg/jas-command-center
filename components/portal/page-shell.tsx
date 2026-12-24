import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { cn } from '@/lib/cn'

/** A Hebrew portal page: the way back, a title, one sentence on what the page is for. */
export function PortalPage({ title, intro, back = { href: '/portal', label: 'חזרה לפורטל' }, actions, wide, children }: {
  title: string
  /** A page with a wide table (urban renewal's projects): the full portal width instead of a reading column. */
  wide?: boolean
  intro?: React.ReactNode
  back?: { href: string; label: string }
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className={cn('mx-auto', wide ? 'max-w-6xl' : 'max-w-3xl')}>
      <Link href={back.href} className="-ms-2 mb-3 inline-flex h-11 items-center gap-1.5 rounded-full px-2 text-sm text-muted hover:bg-sunken hover:text-ink">
        <ArrowRight aria-hidden className="size-4" />
        {back.label}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-ink">{title}</h1>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      {intro ? <p className="mt-1 text-base text-muted">{intro}</p> : null}
      <div className="mt-5 flex flex-col gap-4">{children}</div>
    </div>
  )
}

/** A source that could not be read is said, never shown as an empty list or a 0. */
export function Notice({ tone = 'warn', children }: { tone?: 'warn' | 'bad' | 'info'; children: React.ReactNode }) {
  return (
    <p role={tone === 'info' ? 'status' : 'alert'} className={cn('rounded-lg border px-4 py-3 text-sm', tone === 'bad' ? 'border-bad/30 bg-bad/5 text-bad' : tone === 'warn' ? 'border-warn/30 bg-warn/5 text-warn' : 'border-line bg-sunken text-ink')}>
      {children}
    </p>
  )
}

/** The usual words for a source that answered with something other than data. */
export function sourceProblemHe(state: string, what: string): string {
  return state === 'not_configured' ? `החיבור ל${what} לא מוגדר, ולכן אין כאן נתונים.` : `לא הצלחנו לקרוא את ${what} עכשיו. נסו לרענן בעוד רגע.`
}

export function Stat({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: 'warn' | 'bad' }) {
  return (
    <li className="rounded-lg border border-line bg-surface p-4">
      <div className="text-sm text-muted">{label}</div>
      <div className={cn('mt-1 text-2xl font-extrabold', tone === 'warn' ? 'text-warn' : tone === 'bad' ? 'text-bad' : 'text-ink')}>{value}</div>
      {sub ? <div className="mt-0.5 text-sm text-muted">{sub}</div> : null}
    </li>
  )
}

export const card = 'rounded-lg border border-line bg-surface p-4 sm:p-5'
export const pill = 'inline-flex h-11 items-center justify-center gap-1.5 rounded-full px-5 text-sm font-bold'
export const pillPrimary = `${pill} bg-forest text-cream hover:bg-forest/90`
export const pillQuiet = `${pill} border border-line bg-surface text-ink hover:bg-sunken`
export const fieldCls = 'h-11 w-full rounded-md border border-line bg-surface px-3 text-base text-ink'
export const areaCls = 'min-h-24 w-full rounded-md border border-line bg-surface p-3 text-base text-ink'
