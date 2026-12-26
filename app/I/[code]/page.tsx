import { redirect } from 'next/navigation'
import { requirePageAccess } from '@/lib/auth/session'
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
  let id: string | null = null
  for (const sku of skuCandidates(raw)) {
    id = (await getOpsStore().getItemBySku(sku))?.id ?? null
    if (id) break
  }
  // /inventory/<id> sends shop staff on to the shop's item page by itself.
  redirect(id ? `/inventory/${id}` : `/shop/items?q=${encodeURIComponent(raw)}`)
}
