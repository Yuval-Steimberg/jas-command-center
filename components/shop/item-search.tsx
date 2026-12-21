'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { Check, Loader2, ScanLine } from 'lucide-react'
import { input } from '@/app/(app)/website/forms'
import { RENEWAL_FILTERS, RENEWAL_LABEL_HE, renewalFilterParam, type RenewalFilter } from '@/lib/inventory/renewal'

export interface StatusOption { value: string; label: string; count: number | null }

/**
 * Item search without a page reload: results follow the typing (after a short
 * pause) through the router, so the header, tab bar and keyboard stay put.
 * The query, the status and the renewal levels stay in the URL, so back
 * returns to the same list. Renewal levels are chips: tap several to see
 * items at any of them (e.g. 1 and 2 together).
 */
export function ShopItemSearch({ q, status, options, renewal = [] }: { q: string; status: string; options: StatusOption[]; renewal?: RenewalFilter[] }) {
  const router = useRouter()
  const path = usePathname()
  const [text, setText] = useState(q)
  const [st, setSt] = useState(status)
  const [levels, setLevels] = useState<RenewalFilter[]>(renewal)
  const [busy, start] = useTransition()
  const first = useRef(true)

  const go = (t: string, s: string, r: readonly RenewalFilter[]) => {
    const p = new URLSearchParams()
    if (t.trim()) p.set('q', t.trim())
    if (s !== 'stock') p.set('s', s)
    const rp = renewalFilterParam(r)
    if (rp) p.set('renewal', rp)
    const qs = p.toString()
    start(() => router.replace(qs ? `${path}?${qs}` : path, { scroll: false }))
  }

  useEffect(() => {
    if (first.current) { first.current = false; return }
    const t = setTimeout(() => go(text, st, levels), 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, st, levels])

  return (
    <form role="search" className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); go(text, st, levels) }}>
      <div className="flex flex-col gap-2 sm:flex-row">
      <div className="flex flex-1 gap-2">
        <div className="relative flex-1">
          <input name="q" value={text} onChange={(e) => setText(e.target.value)} dir="rtl" placeholder="קוד, שם, קטגוריה, צבע או חומר" aria-label="חיפוש" enterKeyHint="search" className={`${input.replace('px-3', 'ps-3 pe-10')} h-12 w-full text-base`} />
          {busy ? <Loader2 aria-label="מחפש" className="absolute top-3.5 left-3 h-5 w-5 animate-spin text-muted" /> : null}
        </div>
        <Link href="/shop/scan" aria-label="סריקת תווית" title="סריקת תווית" className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-forest hover:bg-sunken"><ScanLine aria-hidden className="h-6 w-6" /></Link>
      </div>
      <select value={st} onChange={(e) => setSt(e.target.value)} aria-label="סטטוס" className={`${input} h-12 sm:w-48`}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}{o.count != null ? ` (${o.count})` : ''}</option>)}
      </select>
      </div>
      <div role="group" aria-label="רמת חידוש" className="flex flex-wrap items-center gap-2">
        <span aria-hidden className="text-sm text-muted">רמת חידוש:</span>
        {RENEWAL_FILTERS.map((f) => {
          const on = levels.includes(f)
          return (
            <button key={f} type="button" aria-pressed={on} onClick={() => setLevels((l) => (on ? l.filter((x) => x !== f) : [...l, f]))} className={`inline-flex h-11 items-center gap-1 rounded-full border px-3 text-sm ${on ? 'border-forest bg-sage-soft font-semibold text-forest' : 'border-line bg-surface text-ink hover:bg-sunken'}`}>
              {on ? <Check aria-hidden className="h-4 w-4" /> : null}
              {f === 'none' ? 'לא נקבע' : <><span className="num">{f}</span> · <span dir="auto">{RENEWAL_LABEL_HE[f]}</span></>}
            </button>
          )
        })}
        {levels.length ? <button type="button" onClick={() => setLevels([])} className="h-11 px-2 text-sm text-muted underline underline-offset-4">ניקוי</button> : null}
      </div>
    </form>
  )
}
