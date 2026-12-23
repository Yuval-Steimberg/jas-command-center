'use client'

import { useEffect } from 'react'
import { Printer } from 'lucide-react'

export function PrintButton({ label, auto = false }: { label: string; auto?: boolean }) {
  // "Print label" on an item opens this page with ?print=1: the print sheet opens by itself, one click in all.
  useEffect(() => {
    if (!auto) return
    const t = window.setTimeout(() => window.print(), 400)
    return () => window.clearTimeout(t)
  }, [auto])
  return (
    <button type="button" onClick={() => window.print()} className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-brand px-6 text-base font-bold text-forest hover:bg-brand-pressed hover:text-cream">
      <Printer aria-hidden className="h-5 w-5" />{label}
    </button>
  )
}
