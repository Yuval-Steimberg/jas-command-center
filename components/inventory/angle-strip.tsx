import { ANGLE_LABEL, ANGLE_LABEL_HE, photoAngle, sortByAngle } from '@/lib/inventory/angles'
import type { Lang } from '@/components/sales/copy'

/** The extra angles of an item, read-only, each named under its photo. */
export function AngleStrip({ lang, photos, size = 'h-24 w-24' }: { lang: Lang; photos: readonly string[]; size?: string }) {
  if (!photos.length) return null
  const labels = lang === 'he' ? ANGLE_LABEL_HE : ANGLE_LABEL
  return (
    <ul className="flex flex-wrap gap-2">
      {sortByAngle(photos).map((u, i) => {
        const a = photoAngle(u)
        return (
          <li key={`${u}-${i}`} className="flex flex-col items-center gap-1">
            <a href={u} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt={a ? labels[a] : ''} className={`${size} rounded-md border border-line object-cover`} />
            </a>
            {a ? <span className="text-xs text-muted">{labels[a]}</span> : null}
          </li>
        )
      })}
    </ul>
  )
}
