/**
 * Where a scanned label goes in shop mode (pure, tested; yuval 2026-12-26: "a scan should go straight to paying on the terminal").
 * An item that can be sold, scanned by someone who may sell, opens checkout with that item in the basket; with the card
 * terminal on, checkout's method is already the terminal, so one tap on Pay pushes the amount. The scan itself never pushes:
 * a stray scan must not start a charge, and the seller can still add more items or a discount first.
 * Anything else (sold, held, at no units, or a person who may not sell) opens the item page, as before.
 */
import type { Item } from '@/lib/ops/types'
import { AVAILABLE } from './model'

export function scanDestination(item: Pick<Item, 'id' | 'status' | 'quantity'>, { canSell, shop }: { canSell: boolean; shop: boolean }): string {
  if (!shop) return `/inventory/${item.id}`
  const sellable = AVAILABLE.includes(item.status) && item.quantity > 0
  return canSell && sellable ? `/shop/sell?item=${item.id}` : `/shop/items/${item.id}`
}
