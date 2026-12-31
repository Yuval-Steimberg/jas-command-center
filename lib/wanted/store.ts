import 'server-only'
import { authMode } from '@/lib/auth/mode'
import { supabaseAdmin } from '@/lib/supabase'
import { ConflictError, OpsSetupError } from '@/lib/ops/store'
import { fail, PAGE } from '@/lib/ops/supabase'
import { toItemCategory } from '@/lib/inventory/categories'
import type { CloseReason, WantedOffer, WantedRequest } from './model'

/**
 * "מחפשים" requests and the items offered for them (migration 0025). Status
 * changes are conditional on the `updated_at` the screen was loaded with (a
 * stale one is a ConflictError). An offer is one row per request + item, and
 * recording it twice keeps the first. Before 0025 runs, every call throws
 * OpsSetupError, which the pages show as "run 0025".
 */
export interface WantedStore {
  list(): Promise<WantedRequest[]>
  get(id: string): Promise<WantedRequest | null>
  create(input: Omit<WantedRequest, 'id' | 'status' | 'closeReason' | 'createdAt' | 'updatedAt'>): Promise<WantedRequest>
  update(id: string, expectedUpdatedAt: string, patch: { status?: 'open' | 'closed'; closeReason?: CloseReason | null; expiresAt?: string }): Promise<WantedRequest>
  listOffers(): Promise<WantedOffer[]>
  addOffer(o: Omit<WantedOffer, 'at'>): Promise<void>
}

const setup = () => new OpsSetupError('0025_wanted_requests.sql', 'The "looking for" requests table')
const STALE = 'הבקשה השתנתה מאז שהדף נטען. רעננו ונסו שוב.'

type Row = {
  id: string; contact_id: string; what: string; category: string | null; colour: string | null; max_price_minor: number | null; notes: string | null
  consent_at: string; consent_by: string; status: 'open' | 'closed'; close_reason: CloseReason | null; expires_at: string; created_by: string; created_at: string; updated_at: string
}
const fromRow = (r: Row): WantedRequest => ({
  id: r.id, contactId: r.contact_id, what: r.what, category: toItemCategory(r.category), colour: r.colour, maxPriceMinor: r.max_price_minor == null ? null : Number(r.max_price_minor), notes: r.notes,
  consentAt: r.consent_at, consentBy: r.consent_by, status: r.status, closeReason: r.close_reason, expiresAt: r.expires_at, createdBy: r.created_by, createdAt: r.created_at, updatedAt: r.updated_at,
})

export function memoryWantedStore(rows: Map<string, WantedRequest>, offers: Map<string, WantedOffer>, now = () => new Date().toISOString()): WantedStore {
  let last = ''
  const tick = () => {
    let t = now()
    if (t <= last) t = new Date(new Date(last).getTime() + 1).toISOString()
    return (last = t)
  }
  return {
    async list() {
      return [...rows.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => ({ ...r }))
    },
    async get(id) {
      const r = rows.get(id)
      return r ? { ...r } : null
    },
    async create(input) {
      const t = tick()
      const r: WantedRequest = { ...input, id: crypto.randomUUID(), status: 'open', closeReason: null, createdAt: t, updatedAt: t }
      rows.set(r.id, r)
      return { ...r }
    },
    async update(id, expected, patch) {
      const r = rows.get(id)
      if (!r || r.updatedAt !== expected) throw new ConflictError(STALE)
      const next = { ...r, ...patch, updatedAt: tick() }
      rows.set(id, next)
      return { ...next }
    },
    async listOffers() {
      return [...offers.values()].map((o) => ({ ...o }))
    },
    async addOffer(o) {
      const k = `${o.wantedId}:${o.itemId}`
      if (!offers.has(k)) offers.set(k, { ...o, at: tick() })
    },
  }
}

const g = globalThis as unknown as { __ccWanted?: Map<string, WantedRequest>; __ccWantedOffers?: Map<string, WantedOffer> }

export function getWantedStore(): WantedStore {
  if (authMode().kind !== 'supabase') return memoryWantedStore((g.__ccWanted ??= new Map()), (g.__ccWantedOffers ??= new Map()))
  const db = supabaseAdmin()
  const COLS = 'id, contact_id, what, category, colour, max_price_minor, notes, consent_at, consent_by, status, close_reason, expires_at, created_by, created_at, updated_at'
  return {
    async list() {
      const out: WantedRequest[] = []
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await db.from('cc_wanted').select(COLS).order('created_at', { ascending: false }).range(from, from + PAGE - 1)
        if (error) fail(error, setup)
        const page = (data ?? []) as Row[]
        out.push(...page.map(fromRow))
        if (page.length < PAGE) break
      }
      return out
    },
    async get(id) {
      const { data, error } = await db.from('cc_wanted').select(COLS).eq('id', id).maybeSingle()
      if (error) fail(error, setup)
      return data ? fromRow(data as Row) : null
    },
    async create(i) {
      const { data, error } = await db
        .from('cc_wanted')
        .insert({ contact_id: i.contactId, what: i.what, category: i.category, colour: i.colour, max_price_minor: i.maxPriceMinor, notes: i.notes, consent_at: i.consentAt, consent_by: i.consentBy, expires_at: i.expiresAt, created_by: i.createdBy })
        .select(COLS)
        .single()
      if (error) fail(error, setup)
      return fromRow(data as Row)
    },
    async update(id, expected, patch) {
      const row: Record<string, unknown> = { updated_at: new Date().toISOString() }
      if (patch.status) row.status = patch.status
      if (patch.closeReason !== undefined) row.close_reason = patch.closeReason
      if (patch.expiresAt) row.expires_at = patch.expiresAt
      const { data, error } = await db.from('cc_wanted').update(row).eq('id', id).eq('updated_at', expected).select(COLS)
      if (error) fail(error, setup)
      const r = (data ?? [])[0] as Row | undefined
      if (!r) throw new ConflictError(STALE)
      return fromRow(r)
    },
    async listOffers() {
      const out: WantedOffer[] = []
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await db.from('cc_wanted_offers').select('wanted_id, item_id, kind, at, by_email').order('at').range(from, from + PAGE - 1)
        if (error) fail(error, setup)
        const page = (data ?? []) as { wanted_id: string; item_id: string; kind: 'sent' | 'dismissed'; at: string; by_email: string }[]
        out.push(...page.map((o) => ({ wantedId: o.wanted_id, itemId: o.item_id, kind: o.kind, at: o.at, byEmail: o.by_email })))
        if (page.length < PAGE) break
      }
      return out
    },
    async addOffer(o) {
      const { error } = await db.from('cc_wanted_offers').upsert({ wanted_id: o.wantedId, item_id: o.itemId, kind: o.kind, by_email: o.byEmail }, { onConflict: 'wanted_id,item_id', ignoreDuplicates: true })
      if (error) fail(error, setup)
    },
  }
}
