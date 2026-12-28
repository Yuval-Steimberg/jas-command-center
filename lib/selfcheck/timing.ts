import 'server-only'
import { env } from '@/lib/env'
import { supabaseAdmin } from '@/lib/supabase'
import { resolveProfile } from '@/lib/auth/session'
import { listWebsiteProductsByIds } from '@/lib/integrations/website/manage'
import { searchGiftCards } from '@/lib/integrations/gift-cards/adapter'
import { getOpsSnapshot } from '@/lib/ops/snapshot'
import { getSalesStore } from '@/lib/sales/store'
import { checkoutData } from '@/lib/sales/views'
import { pairDurations } from './pairs'

/**
 * How long the reads behind a page take in production, each one ALONE and in
 * sequence (the main self-check runs ~50 reads at once, which inflates every
 * number). Called by the "Production check" workflow with ?timing=1. Times
 * only: no data, names or keys.
 */
export interface Timing {
  name: string
  /** Every run in order; the first one may include a cold start of the source. */
  runsMs: (number | null)[]
  medianMs: number | null
  error?: string
}

const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]!
}

/** One read may take this long before it counts as failed; the whole run stops starting reads after BUDGET_MS. */
const STEP_TIMEOUT_MS = 8_000
const BUDGET_MS = 40_000

const within = <T>(p: Promise<T>) =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`no answer in ${STEP_TIMEOUT_MS} ms`)), STEP_TIMEOUT_MS))])

async function time(name: string, runs: number, once: () => Promise<unknown>, deadline: number): Promise<Timing> {
  const runsMs: (number | null)[] = []
  let error: string | undefined
  for (let i = 0; i < runs; i++) {
    if (Date.now() > deadline) {
      error ??= 'skipped: the timing run is out of time'
      break
    }
    const t0 = performance.now()
    try {
      await within(once())
      runsMs.push(Math.round(performance.now() - t0))
    } catch (e) {
      runsMs.push(null)
      error = (e instanceof Error ? e.message : String(e)).slice(0, 160)
    }
  }
  return { name, runsMs, medianMs: median(runsMs.filter((x): x is number => x != null)), ...(error ? { error } : {}) }
}

const must = <T extends { state: string }>(r: T) => {
  if (r.state !== 'ok') throw new Error(`state ${r.state}`)
  return r
}

/**
 * How many asymmetric signing keys the auth server publishes. With one, a
 * session can be verified locally (no round trip per page); with none, every
 * verification is a call to the auth server.
 */
async function authSigningKeys(url: string | null | undefined, anon: string): Promise<number | null> {
  if (!url) return null
  try {
    const r = await fetch(`${url}/auth/v1/.well-known/jwks.json`, { headers: { apikey: anon }, cache: 'no-store', signal: AbortSignal.timeout(STEP_TIMEOUT_MS) })
    if (!r.ok) return null
    const body = (await r.json()) as { keys?: unknown[] }
    return Array.isArray(body.keys) ? body.keys.length : null
  } catch {
    return null
  }
}

export async function runTimings(): Promise<{ region: string | null; authSigningKeys: number | null; timings: Timing[] }> {
  const e = env()
  const db = supabaseAdmin()
  const out: Timing[] = []
  const deadline = Date.now() + BUDGET_MS
  const keys = await authSigningKeys(e.cc.supabaseUrl, e.cc.supabaseAnonKey ?? '')
  // The command center's own database and auth: every page pays these before it reads anything.
  out.push(await time('CC database: one-row query', 3, async () => {
    const { error } = await db.from('cc_profiles').select('id').limit(1)
    if (error) throw new Error(error.message)
  }, deadline))
  out.push(await time('CC auth server: /auth/v1/health', 3, async () => {
    const r = await fetch(`${e.cc.supabaseUrl}/auth/v1/health`, { headers: { apikey: e.cc.supabaseAnonKey ?? '' }, cache: 'no-store', signal: AbortSignal.timeout(STEP_TIMEOUT_MS) })
    await r.body?.cancel()
  }, deadline))
  const { data: owner } = await db.from('cc_profiles').select('auth_user_id').eq('is_active', true).not('auth_user_id', 'is', null).limit(1).maybeSingle()
  if (owner?.auth_user_id) out.push(await time('Signed-in user lookup (profile + roles + permissions)', 2, () => resolveProfile(owner.auth_user_id as string), deadline))
  out.push(await time('Inventory/CRM snapshot (overview, top bar)', 2, async () => must(await getOpsSnapshot()), deadline))
  // What the sale page (/shop/sell, also where a scanned label lands) reads before it can show the basket.
  let payloadKb: number | null = null
  out.push(await time('Shop sale page: items + customers (checkoutData)', 2, async () => {
    payloadKb = Math.round(JSON.stringify(await checkoutData({ crm: true, pii: true })).length / 1024)
  }, deadline))
  if (payloadKb != null) out.push({ name: `Shop sale page: data sent to the phone ≈ ${payloadKb} KB (before compression)`, runsMs: [], medianMs: null })
  out.push(await time('Shop sales, last 30 days', 2, () => getSalesStore().listSales({ since: new Date(Date.now() - 30 * 86_400_000).toISOString(), limit: 500 }), deadline))
  // Sources, through the same adapters the pages use (uncached reads).
  out.push(await time('Website endpoint: one product', 2, async () => must(await listWebsiteProductsByIds([1])), deadline))
  out.push(await time('Gift card endpoint: card search', 2, async () => must(await searchGiftCards('zz-timing')), deadline))
  out.push(...(await recentPairs(db).catch((e: unknown) => [{ name: 'Add item: recorded timings', runsMs: [], medianMs: null, error: (e instanceof Error ? e.message : String(e)).slice(0, 160) }])))
  out.push(...(await recentSaleSteps(db).catch((e: unknown) => [{ name: 'Shop sales: recorded step timings', runsMs: [], medianMs: null, error: (e instanceof Error ? e.message : String(e)).slice(0, 160) }])))
  return { region: process.env.VERCEL_REGION ?? null, authSigningKeys: keys, timings: out }
}

/**
 * Adding an item, as staff lived it: the time between an action's `requested`
 * audit row and its outcome row, per person (photo AI fill = the model call;
 * save = the item write). Plus the save's own step timings where recorded.
 * Newest 30 pairs; times only.
 */
async function recentPairs(db: ReturnType<typeof supabaseAdmin>): Promise<Timing[]> {
  const out: Timing[] = []
  for (const [action, label] of [['inventory.photo.describe', 'Add item: AI fill from the photo (model call)'], ['inventory.create', 'Add item: save']] as const) {
    const { data, error } = await db.from('cc_audit_log').select('at, actor_email, outcome').eq('action', action).order('at', { ascending: false }).limit(120)
    if (error) throw new Error(error.message)
    const xs = pairDurations((data ?? []) as { at: string; actor_email: string; outcome: string }[]).slice(0, 30)
    out.push(xs.length ? { name: `${label} (${xs.length} recent)`, runsMs: xs.slice(0, 5), medianMs: median(xs) } : { name: `${label}: no recorded pairs yet`, runsMs: [], medianMs: null })
  }
  const { data } = await db.from('cc_audit_log').select('detail').eq('action', 'inventory.create').eq('outcome', 'succeeded').not('detail->ms', 'is', null).order('at', { ascending: false }).limit(30)
  const rows = (data ?? []).map((r) => (r as { detail: { ms?: Record<string, number> } }).detail.ms).filter((m): m is Record<string, number> => !!m)
  for (const step of [...new Set(rows.flatMap((m) => Object.keys(m)))]) {
    const ys = rows.map((m) => m[step]).filter((x): x is number => typeof x === 'number')
    out.push({ name: `Add item save (${ys.length} recorded): ${step}`, runsMs: ys.slice(0, 5), medianMs: median(ys) })
  }
  return out
}

/**
 * What real checkouts spent their time on: the step timings each sale keeps on
 * its audit row (app/(app)/sales/actions.ts), median per step over the last
 * 30. `runsMs` lists the newest five. Times only.
 */
async function recentSaleSteps(db: ReturnType<typeof supabaseAdmin>): Promise<Timing[]> {
  const out: Timing[] = []
  for (const [action, label] of [['sale.create', 'sale'], ['sale.terminal_charge', 'terminal push']] as const) {
    const { data, error } = await db.from('cc_audit_log').select('detail').eq('action', action).eq('outcome', 'succeeded').not('detail->ms', 'is', null).order('at', { ascending: false }).limit(30)
    if (error) throw new Error(error.message)
    const rows = (data ?? []).map((r) => (r as { detail: { ms?: Record<string, number> } }).detail.ms).filter((m): m is Record<string, number> => !!m)
    if (!rows.length) {
      out.push({ name: `Shop ${label}: no recorded timings yet`, runsMs: [], medianMs: null })
      continue
    }
    const steps = [...new Set(rows.flatMap((m) => Object.keys(m)))]
    for (const step of steps) {
      const xs = rows.map((m) => m[step]).filter((x): x is number => typeof x === 'number')
      out.push({ name: `Shop ${label} (${xs.length} of the last ${rows.length}): ${step}`, runsMs: xs.slice(0, 5), medianMs: median(xs) })
    }
  }
  return out
}
