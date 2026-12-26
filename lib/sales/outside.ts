import type { PaymentMethod, SaleInput } from './model'

/**
 * "Sold outside the system" (yuval, 2026-12-26): a piece that left by a way the
 * command center did not see (a phone deal, a market stall, a payment straight
 * to Bit) is marked sold from its item page. It is recorded as an ordinary shop
 * sale, so stock, the website and every sales figure follow by the same path
 * as a counter sale; it is handed over at once (the buyer already has it) and
 * never touches the card terminal. Pure.
 */

/** Every outside sale's note starts with this; it is how the undo button finds one. */
export const OUTSIDE_NOTE = 'נמכר מחוץ למערכת'

/** How it was paid, as the person knows it. `unknown` = paid, way not known; `unpaid` = nothing recorded. */
export const OUTSIDE_PAYMENTS = ['unknown', 'cash', 'bit', 'transfer', 'card', 'unpaid'] as const
export type OutsidePayment = (typeof OUTSIDE_PAYMENTS)[number]

export const OUTSIDE_PAYMENT_HE: Record<OutsidePayment, string> = {
  unknown: 'לא ידוע',
  cash: 'מזומן',
  bit: 'ביט',
  transfer: 'העברה',
  card: 'אשראי (כבר חויב)',
  unpaid: 'עוד לא שולם',
}

const METHOD: Record<Exclude<OutsidePayment, 'unpaid'>, PaymentMethod> = { unknown: 'other', cash: 'cash', bit: 'bit', transfer: 'transfer', card: 'card' }

export const isOutsideSale = (note: string | null | undefined) => !!note && note.startsWith(OUTSIDE_NOTE)

export interface OutsideForm {
  units: number
  unitPriceMinor: number
  payment: OutsidePayment
  note: string | null
}

/** The sale a mark-as-sold records, or why not. Units default to what is left; the price to the asking price (the form fills both). */
export function outsideSaleInput(
  item: { id: string; version: number; quantity: number; status: string },
  f: OutsideForm,
): { ok: true; input: SaleInput } | { ok: false; message: string } {
  if (!['in_storage', 'listed', 'reserved'].includes(item.status)) return { ok: false, message: 'הפריט כבר לא במלאי, ולכן אי אפשר לסמן אותו כנמכר.' }
  if (!Number.isInteger(f.units) || f.units < 1) return { ok: false, message: 'כמה יחידות נמכרו? לפחות אחת.' }
  if (f.units > item.quantity) return { ok: false, message: `יש במלאי רק ${item.quantity} יחידות.` }
  if (!Number.isInteger(f.unitPriceMinor) || f.unitPriceMinor < 0) return { ok: false, message: 'מחיר המכירה לא תקין.' }
  if (!(OUTSIDE_PAYMENTS as readonly string[]).includes(f.payment)) return { ok: false, message: 'בחרו איך שולם.' }
  const total = f.units * f.unitPriceMinor
  const way = f.payment === 'unknown' ? 'אמצעי התשלום לא ידוע' : f.payment === 'unpaid' ? 'עוד לא שולם' : `שולם ב${OUTSIDE_PAYMENT_HE[f.payment]}`
  const note = [OUTSIDE_NOTE, way, f.note?.trim()].filter(Boolean).join(' · ').slice(0, 1000)
  return {
    ok: true,
    input: {
      contactId: null,
      note,
      lines: [{ itemId: item.id, version: item.version, quantity: f.units, unitPriceMinor: f.unitPriceMinor, fulfilment: 'pickup' }],
      payment: f.payment === 'unpaid' || total === 0 ? null : { amountMinor: total, method: METHOD[f.payment], note: OUTSIDE_NOTE },
    },
  }
}

/** What undoing an outside sale gives back: every payment recorded on it, in the way it came (net of earlier refunds). */
export function outsideUndoRefund(payments: { amountMinor: number; method: PaymentMethod }[]): { amountMinor: number; method: PaymentMethod } | null {
  const net = payments.reduce((a, p) => a + p.amountMinor, 0)
  if (net <= 0) return null
  return { amountMinor: net, method: payments.find((p) => p.amountMinor > 0)?.method ?? 'other' }
}
