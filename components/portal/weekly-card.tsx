import Link from 'next/link'
import { ChevronLeft, Newspaper } from 'lucide-react'
import { getWeeklyStore } from '@/lib/weekly/store'
import { weekLabel } from '@/lib/weekly/model'

function Shell({ sub, badge }: { sub: string; badge?: string }) {
  return (
    <Link href="/portal/weekly" className="group flex min-h-20 items-center gap-3 rounded-lg p-4 hover:bg-sunken">
      <span aria-hidden className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-sage-soft text-forest">
        <Newspaper className="size-6" strokeWidth={1.75} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 text-base font-bold leading-tight text-ink">
          הסיכום השבועי
          {badge ? <span className="rounded-full bg-sage-soft px-2 py-0.5 text-xs font-medium text-forest">{badge}</span> : null}
        </span>
        <span className="mt-1 block truncate text-xs text-muted sm:text-sm">{sub}</span>
      </span>
      <ChevronLeft aria-hidden className="size-5 shrink-0 text-forest" />
    </Link>
  )
}

/** The home card: names the latest published week. A failed read still leaves a working card (the list page says what is wrong). */
export async function WeeklyCard({ write }: { write: boolean }) {
  let sub = write ? 'מקליטים את השבוע, Claude מסכם, אתם מפרסמים' : 'מה קרה השבוע ב-JAS'
  let badge: string | undefined
  try {
    const [latest] = await getWeeklyStore().list({ includeDrafts: false, limit: 1 })
    if (latest) {
      sub = `${weekLabel(latest.weekStart)} · ${latest.report.title}`
      if (Date.now() - new Date(latest.publishedAt ?? latest.updatedAt).getTime() < 3 * 86_400_000) badge = 'חדש'
    }
  } catch {
    // Not set up yet, or unreadable: the card still opens the list.
  }
  return <Shell sub={sub} badge={badge} />
}

export function WeeklyCardSkeleton() {
  return <Shell sub="מה קרה השבוע ב-JAS" />
}
