/**
 * Refunding a shop-terminal card payment through Grow (refundTransaction).
 * Pure: the request, the answer, and the rules for when we may call it, so
 * the return action, the screen and the tests share one definition.
 *
 * Grow's docs (developers.grow.business/reference/refund-transaction): a
 * server-side POST to {base}/refundTransaction with userId, transactionId,
 * transactionToken, refundSum (major units) and optionally pageCode. Grow's
 * own rules (support, 2026-12-27): a FULL refund any time, including the day
 * of the sale; a PARTIAL refund only from the day after; the processing fee
 * is not returned; the Grow account needs enough free balance.
 *
 * ⚠️ Unverified until the first real refund: whether the terminal's server
 * update carries transactionToken (the field is read from the update stored
 * on the charge; the production check lists which update fields arrive), and
 * the answer's shape (parsed like Grow's other Light Server answers).
 */
import { growSum, type GrowTerminalConfig } from './grow-terminal'

/** off = no Grow refunds; test = only the owner role (for the first real ₪1 refund); on = everyone who may take a return. */
export const REFUND_MODES = ['off', 'test', 'on'] as const
export type RefundMode = (typeof REFUND_MODES)[number]
export const refundMode = (raw: string | undefined): RefundMode => ((REFUND_MODES as readonly string[]).includes(raw ?? '') ? (raw as RefundMode) : 'off')

/** The request id prefix of a refund recorded after Grow confirmed it; also how earlier Grow refunds of a charge are counted. */
export const growRefundRef = (chargeId: string) => `growrefund:${chargeId}:`

export interface RefundableCharge {
  id: string
  status: string
  paidMinor: number | null
  transactionId: string | null
  /** When Grow's server update recorded the payment (the charge's last update once paid). */
  paidAt: string
  raw: Record<string, string> | null
}

export type RefundPlan =
  | { ok: true; chargeId: string; transactionId: string; transactionToken: string; refundMinor: number; full: boolean }
  | { ok: false; reason: 'no_card_charge' | 'no_token' | 'too_much' | 'partial_same_day'; message: string }

/** Israel calendar day of an instant, YYYY-MM-DD. */
export function israelDay(at: Date | string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(at))
}

export const tokenOf = (raw: Record<string, string> | null) => raw?.transactionToken?.trim() || null

/**
 * Which paid terminal charge of the sale can give back `refundMinor`, or why
 * none can. Only one charge per refund (Grow refunds one transaction); what a
 * charge already gave back is subtracted (`refundedByCharge`, from the sale's
 * recorded Grow refunds). The newest charge that can cover it wins.
 */
export function planGrowRefund(
  charges: readonly RefundableCharge[],
  refundedByCharge: Readonly<Record<string, number>>,
  refundMinor: number,
  now: Date = new Date(),
): RefundPlan {
  const paid = charges.filter((c) => c.status === 'paid' && (c.paidMinor ?? 0) > 0 && c.transactionId).sort((a, b) => b.paidAt.localeCompare(a.paidAt))
  if (!paid.length) return { ok: false, reason: 'no_card_charge', message: 'המכירה לא שולמה במסופון, אז אין עסקת אשראי לזכות דרך Grow.' }
  const left = (c: RefundableCharge) => (c.paidMinor ?? 0) - (refundedByCharge[c.id] ?? 0)
  const fits = paid.filter((c) => left(c) >= refundMinor)
  if (!fits.length) return { ok: false, reason: 'too_much', message: 'הסכום גדול ממה שנשאר לזכות בעסקת אשראי אחת. מזכים במסופון או ב-Grow ידנית.' }
  const withToken = fits.filter((c) => tokenOf(c.raw))
  if (!withToken.length) return { ok: false, reason: 'no_token', message: 'Grow לא שלח לנו את פרטי העסקה שצריך לזיכוי אוטומטי. מזכים במסופון או ב-Grow ידנית.' }
  // A full refund = the whole charge, never refunded before. Anything else is partial, which Grow allows only from the next day.
  const pick = withToken.find((c) => refundMinor === c.paidMinor && !refundedByCharge[c.id]) ?? withToken.find((c) => israelDay(c.paidAt) !== israelDay(now))
  if (!pick) return { ok: false, reason: 'partial_same_day', message: 'Grow מאפשר זיכוי חלקי רק מהיום שאחרי העסקה. אפשר לזכות מחר מדף המכירה, או עכשיו במסופון.' }
  return { ok: true, chargeId: pick.id, transactionId: pick.transactionId!, transactionToken: tokenOf(pick.raw)!, refundMinor, full: refundMinor === pick.paidMinor && !refundedByCharge[pick.id] }
}

export function refundForm(c: Pick<GrowTerminalConfig, 'userId' | 'apiKey' | 'pageCode'>, p: { transactionId: string; transactionToken: string; refundMinor: number }): URLSearchParams {
  const f = new URLSearchParams()
  f.set('userId', c.userId)
  if (c.apiKey) f.set('apiKey', c.apiKey)
  f.set('pageCode', c.pageCode)
  f.set('transactionId', p.transactionId)
  f.set('transactionToken', p.transactionToken)
  f.set('refundSum', growSum(p.refundMinor))
  return f
}

export type RefundAnswer = { ok: true; refundId: string | null } | { ok: false; message: string }

/** {status: 1, data: {...}} = refunded; {status: 0, err: {message}} = refused. Sometimes wrapped in an array. */
export function parseRefundResponse(raw: unknown): RefundAnswer {
  const r = (Array.isArray(raw) ? raw[0] : raw) as Record<string, unknown> | null | undefined
  if (!r || typeof r !== 'object') return { ok: false, message: 'Grow sent an empty answer.' }
  if (String(r.status) === '1') {
    const d = (r.data ?? {}) as Record<string, unknown>
    const id = d.refundId ?? d.transactionId ?? d.asmachta ?? null
    return { ok: true, refundId: id == null || id === '' ? null : String(id) }
  }
  const err = r.err as { message?: unknown } | string | undefined
  const message = typeof err === 'string' ? err : typeof err?.message === 'string' ? err.message : 'Grow did not confirm the refund.'
  return { ok: false, message: message || 'Grow did not confirm the refund.' }
}

/** What each charge already gave back, from the sale's recorded refunds (request id = growRefundRef + …). */
export function refundedByCharge(payments: readonly { amountMinor: number; requestId: string }[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of payments) {
    const m = /^growrefund:([^:]+):/.exec(p.requestId)
    if (m && p.amountMinor < 0) out[m[1]!] = (out[m[1]!] ?? 0) - p.amountMinor
  }
  return out
}
