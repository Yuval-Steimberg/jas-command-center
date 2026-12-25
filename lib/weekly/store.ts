import 'server-only'
import { authMode } from '@/lib/auth/mode'
import { supabaseAdmin } from '@/lib/supabase'
import { ConflictError, OpsSetupError } from '@/lib/ops/store'
import { fail } from '@/lib/ops/supabase'
import { ReportSchema, type WeeklyRecord, type WeeklyReport } from './model'

/**
 * Weekly summaries (migration 0023). Drafts and published reports in one
 * table; the team reads only `published`. Every change is conditional on the
 * `updated_at` the screen was loaded with, so two open tabs never overwrite
 * each other silently (a stale save is a ConflictError). Before 0023 runs,
 * every call throws OpsSetupError, which the pages show as "run 0023".
 */
export interface WeeklyStore {
  list(opts: { includeDrafts: boolean; limit?: number }): Promise<WeeklyRecord[]>
  get(id: string): Promise<WeeklyRecord | null>
  create(input: { weekStart: string; report: WeeklyReport; transcript: string; createdBy: string }): Promise<WeeklyRecord>
  update(id: string, expectedUpdatedAt: string, patch: { weekStart?: string; report?: WeeklyReport; status?: WeeklyRecord['status'] }): Promise<WeeklyRecord>
  /** Drafts only: a published report is taken back to a draft first, so nothing the team read vanishes by one tap. */
  removeDraft(id: string, expectedUpdatedAt: string): Promise<void>
}

const setup = () => new OpsSetupError('0023_weekly_reports.sql', 'The weekly summaries table')
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const STALE = 'changed since it was loaded'

const order = (a: WeeklyRecord, b: WeeklyRecord) => b.weekStart.localeCompare(a.weekStart) || b.createdAt.localeCompare(a.createdAt)

export function memoryWeeklyStore(rows: Map<string, WeeklyRecord>, now = () => new Date().toISOString()): WeeklyStore {
  // Strictly increasing, so two writes in the same millisecond still differ (the conditional checks depend on it).
  let last = ''
  const tick = () => {
    let t = now()
    if (t <= last) t = new Date(new Date(last).getTime() + 1).toISOString()
    return (last = t)
  }
  return {
    async list({ includeDrafts, limit = 100 }) {
      return [...rows.values()].filter((r) => includeDrafts || r.status === 'published').sort(order).slice(0, limit)
    },
    async get(id) {
      return rows.get(id) ?? null
    },
    async create(input) {
      const t = tick()
      const r: WeeklyRecord = { id: crypto.randomUUID(), status: 'draft', publishedAt: null, createdAt: t, updatedAt: t, ...input }
      rows.set(r.id, r)
      return r
    },
    async update(id, expected, patch) {
      const r = rows.get(id)
      if (!r) throw new ConflictError('That summary no longer exists.')
      if (r.updatedAt !== expected) throw new ConflictError(`The summary ${STALE}.`)
      const t = tick()
      const publishedAt = patch.status === 'published' ? (r.status === 'published' ? r.publishedAt : t) : patch.status === 'draft' ? null : r.publishedAt
      const next: WeeklyRecord = { ...r, ...patch, publishedAt, updatedAt: t }
      rows.set(id, next)
      return next
    },
    async removeDraft(id, expected) {
      const r = rows.get(id)
      if (!r) return
      if (r.status !== 'draft') throw new ConflictError('Only a draft can be deleted. Take it back to a draft first.')
      if (r.updatedAt !== expected) throw new ConflictError(`The summary ${STALE}.`)
      rows.delete(id)
    },
  }
}

type Row = { id: string; week_start: string; status: WeeklyRecord['status']; report: unknown; transcript: string; created_by: string; created_at: string; updated_at: string; published_at: string | null }
const COLS = 'id, week_start, status, report, transcript, created_by, created_at, updated_at, published_at'

function fromRow(r: Row): WeeklyRecord {
  const report = ReportSchema.safeParse(r.report)
  return {
    id: r.id,
    weekStart: r.week_start,
    status: r.status,
    // A row edited by hand into another shape still opens, with what can be read.
    report: report.success ? report.data : { title: 'סיכום שבועי', headline: '', sections: [], figures: [] },
    transcript: r.transcript,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    publishedAt: r.published_at,
  }
}

const g = globalThis as unknown as { __ccWeekly?: Map<string, WeeklyRecord> }

export function getWeeklyStore(): WeeklyStore {
  if (authMode().kind !== 'supabase') return memoryWeeklyStore((g.__ccWeekly ??= new Map()))
  const db = supabaseAdmin()
  return {
    async list({ includeDrafts, limit = 100 }) {
      let q = db.from('cc_weekly_reports').select(COLS)
      if (!includeDrafts) q = q.eq('status', 'published')
      const { data, error } = await q.order('week_start', { ascending: false }).order('created_at', { ascending: false }).limit(limit)
      if (error) fail(error, setup)
      return ((data ?? []) as Row[]).map(fromRow)
    },
    async get(id) {
      if (!UUID.test(id)) return null
      const { data, error } = await db.from('cc_weekly_reports').select(COLS).eq('id', id).maybeSingle()
      if (error) fail(error, setup)
      return data ? fromRow(data as Row) : null
    },
    async create(input) {
      const { data, error } = await db
        .from('cc_weekly_reports')
        .insert({ week_start: input.weekStart, report: input.report, transcript: input.transcript, created_by: input.createdBy })
        .select(COLS)
        .single()
      if (error) fail(error, setup)
      return fromRow(data as Row)
    },
    async update(id, expected, patch) {
      const set: Record<string, unknown> = { updated_at: new Date().toISOString() }
      if (patch.weekStart) set.week_start = patch.weekStart
      if (patch.report) set.report = patch.report
      if (patch.status) {
        set.status = patch.status
        if (patch.status === 'draft') set.published_at = null
      }
      // The first publication keeps its time; republishing after an edit does not move it.
      if (patch.status === 'published') {
        const cur = await this.get(id)
        if (cur && cur.status !== 'published') set.published_at = set.updated_at
      }
      const { data, error } = await db.from('cc_weekly_reports').update(set).eq('id', id).eq('updated_at', expected).select(COLS)
      if (error) fail(error, setup)
      if (!data?.length) throw new ConflictError(`The summary ${STALE}.`)
      return fromRow(data[0] as Row)
    },
    async removeDraft(id, expected) {
      const { data, error } = await db.from('cc_weekly_reports').delete().eq('id', id).eq('status', 'draft').eq('updated_at', expected).select('id')
      if (error) fail(error, setup)
      if (!data?.length) {
        const cur = await this.get(id)
        if (cur) throw new ConflictError(cur.status !== 'draft' ? 'Only a draft can be deleted. Take it back to a draft first.' : `The summary ${STALE}.`)
      }
    },
  }
}
