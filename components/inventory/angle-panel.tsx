'use client'

import { useState } from 'react'
import { saveAnglePhotosAction } from '@/app/(app)/inventory/photo-actions'
import { angleCoverage } from '@/lib/inventory/angles'
import type { Lang } from '@/components/sales/copy'
import { AnglePhotos } from './angle-photos'

/**
 * The angles of an existing item, on its page: each change is saved at once
 * (conditional on the version the page loaded) and a listed item's website
 * gallery follows. No edit form to open, so catching up on old stock is one
 * tap per photo.
 */
export function AnglePanel({ lang, id, version, photos: initial, hasMain, canWrite }: {
  lang: Lang
  id: string
  version: number
  photos: string[]
  hasMain: boolean
  canWrite: boolean
}) {
  const he = lang === 'he'
  const [photos, setPhotos] = useState(initial)
  const [ver, setVer] = useState(version)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const missing = angleCoverage({ photoUrl: hasMain ? 'x' : null, extraPhotos: photos }).missing.length

  async function save(next: string[]) {
    const was = photos
    setPhotos(next)
    setSaving(true)
    setNote(null)
    try {
      const r = await saveAnglePhotosAction({ id, version: ver, photos: next })
      if (r.ok && r.version) {
        setVer(r.version)
        setNote({ ok: true, text: he ? 'נשמר.' : 'Saved.' })
      } else {
        setPhotos(was)
        setNote({ ok: false, text: r.message ?? (he ? 'לא נשמר.' : 'Not saved.') })
      }
    } catch (e) {
      setPhotos(was)
      setNote({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setSaving(false)
    }
  }

  if (!canWrite) return null
  return (
    <details id="angles" className="rounded-lg border border-line bg-surface p-3" open={missing > 0}>
      <summary className="cursor-pointer text-sm font-semibold text-ink">
        {he ? 'תמונות מכל הצדדים' : 'Photos from every side'}
        <span className="ms-2 font-normal text-muted">{missing ? (he ? `חסרות ${missing}` : `${missing} missing`) : (he ? 'הכול יש' : 'complete')}</span>
      </summary>
      <div className="mt-2">
        <AnglePhotos lang={lang} photos={photos} onChange={save} disabled={saving} titled={false} />
        {note ? <p role="status" dir="auto" className={`mt-2 text-sm ${note.ok ? 'text-ok' : 'text-bad'}`}>{note.text}</p> : null}
      </div>
    </details>
  )
}
