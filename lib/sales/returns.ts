import { keptQty, saleMoney, type PaymentMethod, type Sale, type SaleLine, type SalePayment } from './model'

/**
 * Shop-mode returns ("החזרת פריט", /shop/return): pure helpers, so the screen's
 * preview and the server's refund are the same number. The money itself
 * (cash from the till, a card refund on the terminal or in Grow) is done by a
 * person; the command center records it as a negative payment on the sale.
 */

type Money = Pick<Sale, 'totalMinor' | 'discountMinor'>
type Line = Pick<SaleLine, 'id' | 'quantity' | 'returnedQty' | 'unitPriceMinor' | 'discountMinor'>

/**
 * The refund THIS return adds: how much more the customer has overpaid once
 * `units` of `lineId` come back (`saleMoney` balance below zero, after minus
 * before). An unpaid sale owes nothing, a deposit only what exceeds the new
 * total, and an earlier return whose money was kept (store credit) is not
 * swept into this one. Net of the sale discount, like every return figure.
 */
export function refundAfterReturn(sale: Money, lines: readonly Line[], payments: readonly Pick<SalePayment, 'amountMinor'>[], lineId: string, units: number): number {
  const owed = (ls: readonly Line[]) => Math.max(0, -saleMoney(sale, [...ls], [...payments]).balanceMinor)
  const after = lines.map((l) => (l.id === lineId ? { ...l, returnedQty: Math.min(l.quantity, l.returnedQty + units) } : l))
  return Math.max(0, owed(after) - owed(lines))
}

/** The refund for 1…kept units, index 0 = one unit (the screen updates as the count changes). */
export function refundTable(sale: Money, lines: readonly Line[], payments: readonly Pick<SalePayment, 'amountMinor'>[], lineId: string): number[] {
  const line = lines.find((l) => l.id === lineId)
  if (!line) return []
  return Array.from({ length: keptQty(line) }, (_, i) => refundAfterReturn(sale, lines, payments, lineId, i + 1))
}

/** Money goes back the way it came: the newest payment's method, else cash. */
export function refundMethodOf(payments: readonly Pick<SalePayment, 'amountMinor' | 'method' | 'at'>[]): PaymentMethod {
  const paid = payments.filter((p) => p.amountMinor > 0).sort((a, b) => b.at.localeCompare(a.at))
  return paid[0]?.method ?? 'cash'
}

export const RETURN_REASONS_HE = ['פגם או נזק', 'לא מתאים/ה', 'הלקוח/ה התחרט/ה'] as const
export const OTHER_REASON = 'אחר'

/** The reason stored on the movement: a chip, a chip + words, or words alone (≥ 3 characters). Null = not enough to record. */
export function returnReason(choice: string | null | undefined, note: string | null | undefined): string | null {
  const c = (RETURN_REASONS_HE as readonly string[]).includes(choice ?? '') ? choice! : null
  const n = (note ?? '').trim().slice(0, 400)
  const text = c && n ? `${c}: ${n}` : c ?? n
  return text.length >= 3 ? text : null
}
