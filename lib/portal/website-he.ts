/**
 * The website's order states in the words the shop uses, and which state a
 * person may move an order to from the portal. Mirrors the console's order
 * form (fulfilment only: paid → processing → shipped → delivered and back one
 * step); payment and cancellation stay with Grow and the website. Pure.
 */
export const ORDER_STATUS_HE: Record<string, string> = {
  pending: 'מחכה לתשלום',
  paid: 'שולם, צריך להכין',
  processing: 'בהכנה',
  shipped: 'נשלח',
  delivered: 'נמסר ללקוח',
  cancelled: 'בוטל',
}

export const ORDER_NEXT: Record<string, string[]> = {
  paid: ['processing', 'shipped', 'delivered'],
  processing: ['shipped', 'delivered', 'paid'],
  shipped: ['delivered', 'processing'],
  delivered: ['shipped'],
}

export const orderStatusHe = (s: string) => ORDER_STATUS_HE[s] ?? s
