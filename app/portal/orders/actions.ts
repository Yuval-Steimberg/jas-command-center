'use server'

import { revalidatePath } from 'next/cache'
import { setOrderStatusAction } from '@/app/(app)/website/actions'
import { orderStatusHe } from '@/lib/portal/website-he'

export type OrderState = { ok?: boolean; message?: string }

/**
 * Moving a website order along from the portal: the console's own action
 * (permission, audit, the conditional website write), its answer in Hebrew.
 */
export async function setOrderStatusHe(_prev: OrderState, form: FormData): Promise<OrderState> {
  const r = await setOrderStatusAction({}, form)
  revalidatePath('/portal/orders')
  if (r.ok) return { ok: true, message: `ההזמנה עכשיו: ${orderStatusHe(String(form.get('to') ?? ''))}.` }
  const m = r.message ?? ''
  if (/permission/i.test(m)) return { ok: false, message: 'אין לך הרשאה לשנות הזמנות.' }
  if (/already has/i.test(m)) return { ok: false, message: 'ההזמנה כבר במצב הזה.' }
  if (/changed|409|stale|reload/i.test(m)) return { ok: false, message: 'ההזמנה השתנתה בינתיים. רעננו את הדף ונסו שוב.' }
  return { ok: false, message: `לא נשמר. ${m}` }
}
