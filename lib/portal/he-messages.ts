/**
 * The console's answers (English, written for the console) said in Hebrew for
 * the portal's pages. The console action stays the one place that checks,
 * audits and writes; the portal only translates what it answered. A message
 * nobody mapped is shown after a Hebrew lead, never dropped. Pure.
 */
export type HeState = { ok?: boolean; message?: string; url?: string; at?: number }

const COMMON: [RegExp, string][] = [
  [/permission|your role cannot|not allowed/i, 'אין לך הרשאה לפעולה הזו.'],
  [/changed since|reload|409|stale|someone else/i, 'מישהו אחר שינה את זה בינתיים. רעננו את הדף ונסו שוב.'],
  [/not connected|not configured|set [A-Z_]+/i, 'החיבור למערכת לא מוגדר, ולכן אי אפשר לשמור מכאן. פנו למי שמתחזק את המערכות.'],
  [/timed? ?out|could not be read|fetch failed|ECONN/i, 'המערכת לא ענתה עכשיו. נסו שוב בעוד רגע.'],
]

/** A failure in Hebrew: a known reason in its own words, otherwise `lead` and the original text. */
export function failHe(message: string | undefined, lead = 'לא נשמר.', extra: [RegExp, string][] = []): string {
  const m = message ?? ''
  for (const [re, he] of [...extra, ...COMMON]) if (re.test(m)) return he
  return m ? `${lead} ${m}` : lead
}

/** The console's answer, with the success said in Hebrew. */
export function toHe(r: { ok?: boolean; message?: string }, success: string, extra: [RegExp, string][] = [], lead?: string): HeState {
  return r.ok ? { ok: true, message: success, at: Date.now() } : { ok: false, message: failHe(r.message, lead, extra), at: Date.now() }
}

/** Contact roles in the shop's words (the console's ROLE_LABEL is English). */
export const CONTACT_ROLE_HE: Record<string, string> = {
  customer: 'לקוח/ה',
  lead: 'מתעניין/ת',
  supplier: 'ספק',
  partner: 'שותף',
  donor: 'תורם/ת',
  volunteer: 'מתנדב/ת',
  refurbisher: 'משפץ/ת',
}

/** Gift card states in the shop's words. */
export const GIFT_STATUS_HE: Record<string, string> = {
  active: 'פעיל',
  partially_redeemed: 'נוצל בחלקו',
  fully_redeemed: 'נוצל במלואו',
  awaiting_payment: 'מחכה לתשלום',
  pending_payment: 'מחכה לתשלום',
  draft: 'טיוטה',
  paid: 'שולם, עוד לא הופעל',
  suspended: 'מושהה',
  refunded: 'הוחזר',
  expired: 'פג תוקף',
  cancelled: 'בוטל',
  reissued: 'הוחלף בשובר חדש',
}
export const giftStatusHe = (s: string) => GIFT_STATUS_HE[s] ?? s.replace(/_/g, ' ')
