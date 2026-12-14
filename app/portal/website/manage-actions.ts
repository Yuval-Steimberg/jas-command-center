'use server'

import { revalidatePath } from 'next/cache'
import { getSession } from '@/lib/auth/session'
import { usesSiteChat } from '@/lib/portal/site-chat-access'
import { toHe, type HeState } from '@/lib/portal/he-messages'
import { WEBSITE_ERRORS_HE } from '@/lib/portal/website-admin-he'
import {
  createCategoryAction,
  deleteBlogPostAction,
  deleteProductAction,
  deleteSubscriberAction,
  saveBlogPostAction,
  savePartnersAction,
  saveProductAction,
  sendCampaignAction,
  setLowStockAction,
  deleteDiscountAction,
  moderateReviewsAction,
  replyReviewAction,
  saveDiscountAction,
  saveShopHoursAction,
  setContentAction,
  updateProductAction,
} from '@/app/(app)/website/actions'

/**
 * The website admin's screens in the portal (owner, 2026-12-14). Each one is
 * the console's own server action: the permission check, the audit and the
 * conditional website write live there, once. This file only keeps these
 * pages to the owner, as the request was, and says the answer in Hebrew.
 */

type ConsoleAction = (prev: { ok?: boolean; message?: string }, form: FormData) => Promise<{ ok?: boolean; message?: string }>

async function asOwner(run: ConsoleAction, form: FormData, success: string | ((r: { message?: string }) => string), path: string): Promise<HeState> {
  const s = await getSession()
  if (!s || !usesSiteChat(s.user.role)) return { ok: false, message: 'ניהול האתר מהפורטל פתוח לבעלי העסק בלבד.', at: Date.now() }
  const r = await run({}, form)
  revalidatePath(path)
  return toHe(r, typeof success === 'string' ? success : success(r), WEBSITE_ERRORS_HE)
}

export async function moderateReviewsHe(_prev: HeState, form: FormData): Promise<HeState> {
  const op = form.get('op')
  return asOwner(moderateReviewsAction, form, op === 'approve' ? 'אושר, ומופיע באתר.' : op === 'hide' ? 'הוסתר מהאתר.' : 'נמחק.', '/portal/website/reviews')
}

export async function replyReviewHe(_prev: HeState, form: FormData): Promise<HeState> {
  return asOwner(replyReviewAction, form, String(form.get('reply') ?? '').trim() ? 'התשובה נשמרה ומופיעה מתחת לביקורת.' : 'התשובה הוסרה.', '/portal/website/reviews')
}

export async function updateProductHe(_prev: HeState, form: FormData): Promise<HeState> {
  return asOwner(updateProductAction, form, 'נשמר. החנות באתר מציגה את זה עכשיו.', '/portal/website/products')
}

export async function setTextHe(_prev: HeState, form: FormData): Promise<HeState> {
  return asOwner(setContentAction, form, 'נשמר. האתר מציג את זה עכשיו.', '/portal/website/texts')
}

export async function saveShopHoursHe(_prev: HeState, form: FormData): Promise<HeState> {
  return asOwner(saveShopHoursAction, form, 'נשמר. התשלום באתר פתוח לפי השעות החדשות.', '/portal/website/hours')
}

export async function saveDiscountHe(_prev: HeState, form: FormData): Promise<HeState> {
  const active = form.get('active') === 'on'
  return asOwner(saveDiscountAction, form, active ? 'הקוד נשמר, ואפשר להשתמש בו בקופה באתר.' : 'הקוד נשמר, כבוי.', '/portal/website/discounts')
}

export async function deleteDiscountHe(_prev: HeState, form: FormData): Promise<HeState> {
  return asOwner(deleteDiscountAction, form, 'הקוד נמחק.', '/portal/website/discounts')
}

// ── Stage 3 (owner, 2026-12-14: "continue to all the pages") ───────────────────
// A create or a delete redirects (to the new post or product, or back to the
// list): `from=portal` sends it to the portal's page instead of the console's.

export async function saveBlogPostHe(_prev: HeState, form: FormData): Promise<HeState> {
  form.set('from', 'portal')
  return asOwner(saveBlogPostAction, form, (r) => (/draft/i.test(r.message ?? '') ? 'נשמר כטיוטה (לא מופיע באתר).' : 'נשמר, והכתבה מופיעה בבלוג באתר.'), '/portal/website/blog')
}

export async function deleteBlogPostHe(_prev: HeState, form: FormData): Promise<HeState> {
  form.set('from', 'portal')
  return asOwner(deleteBlogPostAction, form, 'הכתבה נמחקה.', '/portal/website/blog')
}

export async function saveProductFullHe(_prev: HeState, form: FormData): Promise<HeState> {
  form.set('from', 'portal')
  return asOwner(saveProductAction, form, (r) => (/draft/i.test(r.message ?? '') ? 'נשמר כטיוטה (לא מופיע בחנות).' : 'נשמר. החנות באתר מציגה את זה עכשיו.'), '/portal/website/products')
}

export async function deleteProductHe(_prev: HeState, form: FormData): Promise<HeState> {
  form.set('from', 'portal')
  return asOwner(deleteProductAction, form, 'המוצר נמחק מהחנות.', '/portal/website/products')
}

export async function createCategoryHe(_prev: HeState, form: FormData): Promise<HeState> {
  return asOwner(createCategoryAction, form, 'הקטגוריה נוספה. רעננו את הדף כדי לבחור בה.', '/portal/website/products')
}

export async function setLowStockHe(_prev: HeState, form: FormData): Promise<HeState> {
  return asOwner(setLowStockAction, form, 'נשמר.', '/portal/website/products')
}

export async function savePartnersHe(_prev: HeState, form: FormData): Promise<HeState> {
  return asOwner(savePartnersAction, form, 'נשמר. הלוגואים בדף הבית מתעדכנים עכשיו.', '/portal/website/partners')
}

export async function setListHe(_prev: HeState, form: FormData): Promise<HeState> {
  return asOwner(setContentAction, form, 'הרשימה נשמרה, והאתר מציג אותה עכשיו.', '/portal/website/texts')
}

export async function deleteSubscriberHe(_prev: HeState, form: FormData): Promise<HeState> {
  return asOwner(deleteSubscriberAction, form, 'הוסר מרשימת הדיוור.', '/portal/website/newsletter')
}

/** A send that reached some subscribers is not a failure to retry: it is said as what happened. */
export async function sendCampaignHe(_prev: HeState, form: FormData): Promise<HeState> {
  const s = await getSession()
  if (!s || !usesSiteChat(s.user.role)) return { ok: false, message: 'ניהול האתר מהפורטל פתוח לבעלי העסק בלבד.', at: Date.now() }
  const test = form.get('mode') === 'test'
  const r = await sendCampaignAction({}, form)
  revalidatePath('/portal/website/newsletter')
  const partial = /Sent to (\d+) of (\d+); (\d+) failed/.exec(r.message ?? '')
  if (partial) return { ok: false, message: `נשלח ל-${partial[1]} מתוך ${partial[2]}. ${partial[3]} מיילים לא יצאו אצל ספק הדואר. זה רשום בהיסטוריה; אל תשלחו את אותו דיוור שוב.`, at: Date.now() }
  if (!r.ok && /did not confirm/i.test(r.message ?? '')) return { ok: false, message: 'השליחה לא אושרה עד הסוף. בדקו בהיסטוריה למטה לפני שמנסים שוב, ייתכן שחלק מהמיילים יצאו.', at: Date.now() }
  const n = /Sent to (\d+)/.exec(r.message ?? '')?.[1]
  return toHe(r, test ? 'נשלח עותק ניסיון אליך. בדקו את תיבת הדואר (וגם את הספאם) לפני השליחה לכולם.' : n ? `נשלח ל-${n} נרשמים.` : 'נשלח.', WEBSITE_ERRORS_HE)
}
