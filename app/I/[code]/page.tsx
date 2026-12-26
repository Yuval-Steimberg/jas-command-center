import { redirect } from 'next/navigation'
import { requirePageAccess, userCan } from '@/lib/auth/session'
import { scanDestination } from '@/lib/inventory/scan-target'
import type { Item } from '@/lib/ops/types'
import { getOpsStore } from '@/lib/ops'
import { skuCandidates } from '@/lib/inventory/model'

export const dynamic = 'force-dynamic'

/**
 * What a label's QR opens: HTTPS://…/I/JAS-0218 (`labelUrl`). The code instead of the item's long id keeps
 * the QR small and sparse (29 × 29 modules, not 37 × 37), so a phone reads it from further away. Older labels
 * carry /inventory/<id> and keep working.
 */
export default async function LabelLink({ params }: { params: { code: string } }) {
  await requirePageAccess('inventory:read')
  const raw = decodeURIComponent(params.code).slice(0, 40)
  let item: Item | null = null
  for (const sku of skuCandidates(raw)) {
    item = await getOpsStore().getItemBySku(sku)
    if (item) break
  }
  if (!item) redirect(`/shop/items?q=${encodeURIComponent(raw)}`)
  // A label is a shop label: a sellable item opens checkout with it (terminal preselected, one tap on Pay) for
  // whoever may sell; everyone else gets the item page.
  redirect(scanDestination(item, { shop: true, canSell: await userCan('inventory:financial') }))
}
