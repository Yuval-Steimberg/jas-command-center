'use client'

import Link from 'next/link'
import { ExternalLink } from 'lucide-react'

/** Counts a tap toward the person's most used buttons, without delaying the link. */
export function track(id: string) {
  try {
    navigator.sendBeacon?.('/api/portal/use', new Blob([id], { type: 'text/plain' }))
  } catch {
    // A lost count is harmless; the link opens regardless.
  }
}

/** A portal action link: internal pages through Next's Link, other apps in a new tab (marked with an icon). */
export function TrackedLink({ id, href, external, className, children, mark = true }: { id: string; href: string; external: boolean; className?: string; children: React.ReactNode; /** false where the caller already says it (ActionRow). */ mark?: boolean }) {
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" title="נפתח בלשונית חדשה; הפורטל נשאר פתוח בלשונית הקודמת" className={className} onClick={() => track(id)}>
      {children}
      {/* Says that the portal stays behind in the previous tab (that is the way back). */}
      {mark ? (
        <>
          <ExternalLink aria-hidden data-new-tab className="ms-1.5 inline-block size-3.5 shrink-0 align-[-2px] opacity-60" strokeWidth={1.75} />
          <span className="sr-only"> (נפתח בלשונית חדשה)</span>
        </>
      ) : null}
    </a>
  ) : (
    <Link href={href} className={className} onClick={() => track(id)}>
      {children}
    </Link>
  )
}
