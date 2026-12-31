import Link from 'next/link'
import { Users } from 'lucide-react'
import { requestsForItem } from '@/lib/wanted/service'
import type { Item } from '@/lib/ops/types'
import { OfferButtons } from './wanted'

/**
 * On an item's page: the customers whose "מחפשים" request this item fits, each
 * with a ready WhatsApp. This is the alert at the moment it matters: right
 * after the item is added. Silent when nothing fits, and when the requests
 * table does not exist yet (before migration 0025) or cannot be read.
 */
export async function WantedForItem({ item, write }: { item: Item; write: boolean }) {
  const hits = await requestsForItem(item).catch(() => [])
  if (!hits.length) return null
  return (
    <section aria-labelledby="wanted-here" className="flex flex-col gap-3 rounded-lg border border-forest bg-sage-soft/60 p-3">
      <h2 id="wanted-here" className="flex items-center gap-2 text-base font-bold text-ink">
        <Users aria-hidden className="h-5 w-5 text-forest" />
        {hits.length === 1 ? 'לקוח/ה אחד/ת מחפש/ת פריט כזה' : `${hits.length} לקוחות מחפשים פריט כזה`}
      </h2>
      <ul className="flex flex-col gap-3">
        {hits.map(({ request, contact, why, link }) => (
          <li key={request.id} className="flex flex-col gap-2 rounded-md bg-surface p-3">
            <p className="text-sm text-ink">
              <span className="font-semibold">{contact?.fullName ?? 'לקוח/ה'}</span> מחפש/ת: <span dir="auto">{request.what}</span>
            </p>
            <p className="text-sm text-muted">מתאים לפי {why.join(', ')}{request.notes ? ` · ${request.notes}` : ''}</p>
            {write ? <OfferButtons wantedId={request.id} itemId={item.id} link={link} /> : null}
          </li>
        ))}
      </ul>
      <Link href="/shop/wanted" className="text-sm font-medium text-forest underline underline-offset-2">כל הבקשות</Link>
    </section>
  )
}
