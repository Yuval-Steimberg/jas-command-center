'use server'

import { z } from 'zod'
import { runAct, formShekels, formStr, type ActionState } from '@/lib/ops/act'
import { toItemCategory } from '@/lib/inventory/categories'
import { CLOSE_REASONS, DEFAULT_WANTED_DAYS, colourFamily, isWantedDays, type CloseReason, type WantedDays } from '@/lib/wanted/model'
import { closeWanted, createWanted, recordOffer, renewWanted } from '@/lib/wanted/service'
import type { CurrentUser } from '@/lib/auth/session'

const uuid = z.string().uuid()
const actor = (u: CurrentUser) => ({ email: u.email, name: u.name })

/** runAct answers in English for the console; shop mode is Hebrew. */
const he = (r: ActionState): ActionState => {
  if (r.ok || !r.message) return r
  if (r.message.startsWith('Your role')) return { ok: false, message: 'אין לך הרשאה לפעולה הזו.' }
  return { ok: false, message: r.message.replace(/^Not changed: /, 'לא נשמר: ') }
}

/**
 * A new request. The customer's name and phone are kept on their contact card
 * (matched by phone), never in the audit log; the consent tick is required and
 * recorded with who ticked it.
 */
export async function createWantedAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const price = formShekels(f, 'maxPrice')
  if (Number.isNaN(price)) return { ok: false, message: 'מחיר מקסימלי לא תקין.' }
  const daysRaw = Number(f.get('days'))
  const input = {
    name: formStr(f, 'name', 120) ?? '',
    phone: formStr(f, 'phone', 30) ?? '',
    what: formStr(f, 'what', 300) ?? '',
    category: toItemCategory(formStr(f, 'category', 40)),
    colour: colourFamily(formStr(f, 'colour', 40)),
    maxPriceMinor: price,
    notes: formStr(f, 'notes', 1000),
    days: (isWantedDays(daysRaw) ? daysRaw : DEFAULT_WANTED_DAYS) as WantedDays,
    consent: f.get('consent') === 'yes',
  }
  const r = await runAct('crm', ['crm:write', 'crm:read_pii'], 'crm.wanted_create', 'wanted:new', { what: input.what, category: input.category, colour: input.colour, maxPriceMinor: input.maxPriceMinor, days: input.days, consent: input.consent }, (u) => createWanted(input, actor(u)), ['/shop/wanted', '/shop'])
  return he(r)
}

export async function recordOfferAction(wantedId: string, itemId: string, kind: 'sent' | 'dismissed'): Promise<ActionState> {
  if (!uuid.safeParse(wantedId).success || !uuid.safeParse(itemId).success || (kind !== 'sent' && kind !== 'dismissed')) return { ok: false, message: 'בקשה לא תקינה.' }
  const r = await runAct('crm', ['crm:write'], kind === 'sent' ? 'crm.wanted_offer' : 'crm.wanted_dismiss', `wanted:${wantedId}`, { itemId }, (u) => recordOffer(wantedId, itemId, kind, actor(u)), ['/shop/wanted', '/shop', `/shop/items/${itemId}`])
  return he(r)
}

export async function closeWantedAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const id = uuid.safeParse(f.get('id'))
  const updatedAt = formStr(f, 'updatedAt', 64)
  const reason = String(f.get('reason') ?? '') as CloseReason
  if (!id.success || !updatedAt || !(CLOSE_REASONS as readonly string[]).includes(reason)) return { ok: false, message: 'בחרו למה הבקשה נסגרת.' }
  return he(await runAct('crm', ['crm:write'], 'crm.wanted_close', `wanted:${id.data}`, { reason }, (u) => closeWanted(id.data, updatedAt, reason, actor(u)), ['/shop/wanted', '/shop']))
}

export async function renewWantedAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const id = uuid.safeParse(f.get('id'))
  const updatedAt = formStr(f, 'updatedAt', 64)
  const days = Number(f.get('days'))
  if (!id.success || !updatedAt || !isWantedDays(days)) return { ok: false, message: 'בקשה לא תקינה.' }
  if (f.get('consent') !== 'yes') return { ok: false, message: 'מחדשים רק אחרי שהלקוח/ה הסכים/ה שוב.' }
  return he(await runAct('crm', ['crm:write'], 'crm.wanted_renew', `wanted:${id.data}`, { days }, (u) => renewWanted(id.data, updatedAt, days, actor(u)), ['/shop/wanted', '/shop']))
}
