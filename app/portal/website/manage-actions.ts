'use server'

import { revalidatePath } from 'next/cache'
import { getSession } from '@/lib/auth/session'
import { usesSiteChat } from '@/lib/portal/site-chat-access'
import { toHe, type HeState } from '@/lib/portal/he-messages'
import { WEBSITE_ERRORS_HE } from '@/lib/portal/website-admin-he'
import {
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
