'use client'

import { useEffect } from 'react'

/** Tells the server this summary was opened, once per page view. Renders nothing. */
export function WeeklyOpenBeacon({ id }: { id: string }) {
  useEffect(() => {
    try {
      navigator.sendBeacon?.('/api/portal/weekly-open', new Blob([id], { type: 'text/plain' }))
    } catch {
      // A lost open is harmless.
    }
  }, [id])
  return null
}
