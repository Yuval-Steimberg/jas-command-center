'use client'

import { Download } from 'lucide-react'
import { pillQuiet } from './page-shell'

/** The browser's own print, where "Save as PDF" keeps the text sharp and searchable (no screenshot of the page). */
export function PrintButton({ label = 'הורדה כ-PDF / הדפסה' }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={pillQuiet}>
      <Download aria-hidden className="size-4" /> {label}
    </button>
  )
}
