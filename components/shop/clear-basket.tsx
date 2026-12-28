'use client'

import { useEffect } from 'react'
import { BASKET_KEY, soldThisBasket } from '@/lib/sales/saved-basket'

/** On a sale's page: the basket kept on this device was sold, so the next sale starts empty. */
export function ClearSoldBasket({ requestId }: { requestId: string }) {
  useEffect(() => {
    try {
      if (soldThisBasket(localStorage.getItem(BASKET_KEY), requestId)) localStorage.removeItem(BASKET_KEY)
    } catch {
      // Storage off: nothing was kept.
    }
  }, [requestId])
  return null
}
