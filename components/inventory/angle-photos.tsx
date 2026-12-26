'use client'

import { useRef, useState } from 'react'
import { Camera, Check, ImagePlus, X } from 'lucide-react'
import { uploadItemPhotoAction } from '@/app/(app)/inventory/photo-actions'
import { ANGLES, ANGLE_HINT, ANGLE_HINT_HE, ANGLE_LABEL, ANGLE_LABEL_HE, MAX_EXTRA_PHOTOS, photoAngle, tagPhoto, type Angle } from '@/lib/inventory/angles'
import type { Lang } from '@/components/sales/copy'
import { asForm, prepare } from './photo-prep'

const COPY = {
  he: {
    title: 'תמונות מכל הצדדים',
    optional: 'לא חובה',
    why: 'קונים סומכים על מה שהם רואים. צלמו את הפריט עצמו, בלי עריכה.',
    later: 'אפשר להוסיף גם אחר כך מדף הפריט.',
    fromGallery: 'מהגלריה',
    other: 'אחר',
    remove: 'הסרה',
    angleOf: 'מה רואים בתמונה',
    uploading: 'מעלה…',
    full: `אפשר עד ${MAX_EXTRA_PHOTOS} תמונות נוספות.`,
  },
  en: {
    title: 'Photos from every side',
    optional: 'optional',
    why: 'Buyers trust what they can see. Photograph the real piece, unedited.',
    later: 'You can also add these later from the item page.',
    fromGallery: 'From gallery',
    other: 'Other',
    remove: 'Remove',
    angleOf: 'What the photo shows',
    uploading: 'Uploading…',
    full: `Up to ${MAX_EXTRA_PHOTOS} extra photos.`,
  },
} as const

/**
 * The extra angles of a piece: one button per angle opens the camera for it,
 * "from gallery" adds photos already taken, and every photo says what it shows
 * (changeable). Nothing here is required, and nothing edits a photo: the angles
 * go to the website as the originals (`lib/inventory/angles.ts`).
 * Controlled: `onChange` gets the whole new list.
 */
export function AnglePhotos({ lang, photos, onChange, disabled = false, onBusy, titled = true }: {
  lang: Lang
  photos: string[]
  onChange: (next: string[]) => void | Promise<void>
  disabled?: boolean
  onBusy?: (busy: boolean) => void
  /** False on the item page, where the panel's own heading names it and "later" is now. */
  titled?: boolean
}) {
  const t = COPY[lang]
  const labels = lang === 'he' ? ANGLE_LABEL_HE : ANGLE_LABEL
  const hints = lang === 'he' ? ANGLE_HINT_HE : ANGLE_HINT
  const camRef = useRef<HTMLInputElement>(null)
  const galRef = useRef<HTMLInputElement>(null)
  const pending = useRef<Angle | null>(null)
  const latest = useRef(photos)
  latest.current = photos
  const [busy, setBusy] = useState<Angle | 'gallery' | ''>('')
  const [error, setError] = useState('')
  const room = MAX_EXTRA_PHOTOS - photos.length

  async function add(files: FileList | null, angle: Angle | null) {
    if (!files?.length) return
    setBusy(angle ?? 'gallery')
    onBusy?.(true)
    setError('')
    try {
      for (const file of Array.from(files).slice(0, Math.max(0, MAX_EXTRA_PHOTOS - latest.current.length))) {
        const { blob } = await prepare(file)
        const up = await uploadItemPhotoAction(asForm(blob))
        if (!up.ok || !up.url) throw new Error(up.message ?? 'Upload failed')
        const next = [...latest.current, tagPhoto(up.url, angle)].slice(0, MAX_EXTRA_PHOTOS)
        latest.current = next
        await onChange(next)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy('')
      onBusy?.(false)
      if (camRef.current) camRef.current.value = ''
      if (galRef.current) galRef.current.value = ''
    }
  }

  const shoot = (angle: Angle) => {
    pending.current = angle
    camRef.current?.click()
  }
  const relabel = (i: number, angle: Angle | null) => void onChange(photos.map((u, j) => (j === i ? tagPhoto(u, angle) : u)))
  const remove = (i: number) => void onChange(photos.filter((_, j) => j !== i))
  const off = disabled || !!busy

  return (
    <div className="flex flex-col gap-2" data-angle-photos>
      {titled ? <p className="text-sm font-semibold text-ink">{t.title} <span className="font-normal text-muted">({t.optional})</span></p> : null}
      <p className="text-sm text-muted">{t.why}{titled ? ` ${t.later}` : ''}</p>
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void add(e.target.files, pending.current)} />
      <input ref={galRef} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void add(e.target.files, null)} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {ANGLES.map((a) => {
          const has = photos.some((u) => photoAngle(u) === a)
          return (
            <button
              key={a} type="button" disabled={off || room <= 0} onClick={() => shoot(a)}
              className={`flex min-h-14 items-start gap-2 rounded-md border p-2 text-start text-sm disabled:opacity-60 ${has ? 'border-ok/50 bg-ok/5' : 'border-line hover:bg-sunken'}`}
            >
              {has ? <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-ok" /> : <Camera aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />}
              <span className="flex min-w-0 flex-col">
                <span className="font-medium text-ink">{busy === a ? t.uploading : labels[a]}</span>
                <span className="text-xs text-muted">{hints[a]}</span>
              </span>
            </button>
          )
        })}
        <button type="button" disabled={off || room <= 0} onClick={() => galRef.current?.click()} className="flex min-h-14 items-center gap-2 rounded-md border border-dashed border-line p-2 text-sm hover:bg-sunken disabled:opacity-60">
          <ImagePlus aria-hidden className="h-4 w-4 shrink-0" />{busy === 'gallery' ? t.uploading : t.fromGallery}
        </button>
      </div>
      {photos.length ? (
        <ul className="flex flex-wrap gap-3">
          {photos.map((u, i) => {
            const a = photoAngle(u)
            return (
              <li key={`${u}-${i}`} className="flex w-24 flex-col gap-1">
                <span className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={u} alt={a ? labels[a] : ''} className="h-24 w-24 rounded-md border border-line object-cover" />
                  <button type="button" data-compact disabled={off} aria-label={t.remove} onClick={() => remove(i)} className="absolute -end-2 -top-2 inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface"><X aria-hidden className="h-4 w-4" /></button>
                </span>
                <select aria-label={t.angleOf} value={a ?? ''} disabled={off} onChange={(e) => relabel(i, (e.target.value || null) as Angle | null)} className="h-9 rounded-md border border-line bg-surface px-1 text-xs">
                  {ANGLES.map((x) => <option key={x} value={x}>{labels[x]}</option>)}
                  <option value="">{t.other}</option>
                </select>
              </li>
            )
          })}
        </ul>
      ) : null}
      {room <= 0 ? <p className="text-sm text-muted">{t.full}</p> : null}
      {error ? <p role="status" dir="auto" className="text-sm text-bad">{error}</p> : null}
    </div>
  )
}
