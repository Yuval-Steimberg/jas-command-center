/**
 * The shop counter's basket survives a scan (yuval 2026-12-28: "a cart, then the full amount to the terminal").
 * Pure, tested; the browser part is `components/sales/checkout.tsx`.
 *
 * A label scanned with the phone camera opens /shop/sell?item=<id> as a NEW page, so a basket of two labelled
 * items used to keep only the last one. Checkout keeps its basket in this device's localStorage and a scan adds
 * to it. A basket is forgotten when a sale is made from it (that sale's page clears it), when the seller empties it, or
 * after `BASKET_TTL_MS` without a change, so yesterday's half-built basket never comes back.
 */
export const BASKET_KEY = 'jas-shop-basket'
export const BASKET_TTL_MS = 30 * 60_000

export interface SavedLine {
  /** An item id, or `free:<n>` for a line without a code. */
  key: string
  qty: number
  price: string
  fulfilment: 'pickup' | 'delivery'
  address: string
  date: string
  window: string
  free?: { title: string; category: string }
}
export interface SavedBasket {
  at: number
  /** The checkout page's request id: the sale made from this basket carries it, which is how its page knows to clear it. */
  requestId?: string
  lines: SavedLine[]
}

/** The sale page clears the saved basket only when that basket is the one this sale was made from. */
export function soldThisBasket(raw: string | null, saleRequestId: string): boolean {
  try {
    const b = JSON.parse(raw ?? 'null') as Partial<SavedBasket> | null
    return !!b && b.requestId === saleRequestId
  } catch {
    return false
  }
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

/** The saved lines still worth restoring, or [] (old, unreadable, or nothing). */
export function readBasket(raw: string | null, now: number): SavedLine[] {
  if (!raw) return []
  let b: Partial<SavedBasket> | null
  try {
    b = JSON.parse(raw) as Partial<SavedBasket> | null
  } catch {
    return []
  }
  if (!b || typeof b.at !== 'number' || now - b.at > BASKET_TTL_MS || now < b.at - 60_000 || !Array.isArray(b.lines)) return []
  const out: SavedLine[] = []
  for (const l of b.lines.slice(0, 50) as Partial<SavedLine>[]) {
    if (!l || typeof l.key !== 'string' || !l.key) continue
    const qty = Math.floor(Number(l.qty))
    if (!(qty >= 1)) continue
    const free = l.free && typeof l.free === 'object' ? { title: str(l.free.title, 120), category: str(l.free.category, 60) } : undefined
    if (l.key.startsWith('free:') !== !!free) continue
    out.push({ key: l.key, qty, price: str(l.price, 20), fulfilment: l.fulfilment === 'delivery' ? 'delivery' : 'pickup', address: str(l.address, 300), date: str(l.date, 10), window: str(l.window, 60), ...(free ? { free } : {}) })
  }
  return out
}

/**
 * The basket to show: the saved lines whose item can still be sold (`known`), then each item this page was
 * opened with that is not already in it. A scanned item already in the basket is not added twice.
 */
export function mergeBasket<L extends { key: string }>(saved: L[], opened: L[], known: (key: string) => boolean): L[] {
  const keep = saved.filter((l) => l.key.startsWith('free:') || known(l.key))
  const have = new Set(keep.map((l) => l.key))
  return [...keep, ...opened.filter((l) => !have.has(l.key))]
}

/** The next free key not in use. */
export const nextFreeKey = (lines: { key: string }[]) => `free:${lines.reduce((m, l) => Math.max(m, l.key.startsWith('free:') ? Number(l.key.slice(5)) || 0 : 0), 0) + 1}`
