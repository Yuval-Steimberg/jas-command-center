import 'server-only'
import { authMode } from '@/lib/auth/mode'
import { supabaseAdmin } from '@/lib/supabase'
import { OpsSetupError } from '@/lib/ops/store'
import { fail } from '@/lib/ops/supabase'
import type { WeeklyOpen } from './model'

/**
 * Who opened each published weekly summary (migration 0024). One row per
 * summary and person; an open of the page, not proof it was read. Shown only
 * to whoever may write summaries. Recording never stops anyone from reading:
 * the caller catches every failure.
 */
export interface WeeklyReadStore {
  record(reportId: string, profileId: string): Promise<void>
  forReport(reportId: string): Promise<WeeklyOpen[]>
  /** Number of people who opened each of these summaries. */
  counts(reportIds: string[]): Promise<Map<string, number>>
}

const setup = () => new OpsSetupError('0024_weekly_reads.sql', 'Weekly summary opens')

export function memoryWeeklyReadStore(rows: Map<string, WeeklyOpen & { reportId: string }>, isPublished: (id: string) => Promise<boolean>, now = () => new Date().toISOString()): WeeklyReadStore {
  return {
    async record(reportId, profileId) {
      if (!(await isPublished(reportId))) return
      const k = `${reportId}|${profileId}`
      const r = rows.get(k)
      const t = now()
      rows.set(k, { reportId, profileId, firstOpenedAt: r?.firstOpenedAt ?? t, lastOpenedAt: t, opens: (r?.opens ?? 0) + 1 })
    },
    async forReport(reportId) {
      return [...rows.values()].filter((r) => r.reportId === reportId).map(({ reportId: _r, ...o }) => o)
    },
    async counts(ids) {
      const m = new Map<string, number>()
      for (const r of rows.values()) if (ids.includes(r.reportId)) m.set(r.reportId, (m.get(r.reportId) ?? 0) + 1)
      return m
    },
  }
}

const g = globalThis as unknown as { __ccWeeklyReads?: Map<string, WeeklyOpen & { reportId: string }> }

export function getWeeklyReadStore(): WeeklyReadStore {
  if (authMode().kind !== 'supabase') {
    return memoryWeeklyReadStore((g.__ccWeeklyReads ??= new Map()), async (id) => {
      const { getWeeklyStore } = await import('./store')
      return (await getWeeklyStore().get(id))?.status === 'published'
    })
  }
  const db = supabaseAdmin()
  return {
    async record(reportId, profileId) {
      const { error } = await db.rpc('cc_weekly_open', { p_report: reportId, p_profile: profileId })
      if (error) fail(error, setup)
    },
    async forReport(reportId) {
      const { data, error } = await db.from('cc_weekly_reads').select('profile_id, first_opened_at, last_opened_at, opens').eq('report_id', reportId).limit(1000)
      if (error) fail(error, setup)
      return ((data ?? []) as { profile_id: string; first_opened_at: string; last_opened_at: string; opens: number }[]).map((r) => ({ profileId: r.profile_id, firstOpenedAt: r.first_opened_at, lastOpenedAt: r.last_opened_at, opens: r.opens }))
    },
    async counts(ids) {
      const m = new Map<string, number>()
      if (!ids.length) return m
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db.from('cc_weekly_reads').select('report_id').in('report_id', ids.slice(0, 150)).range(from, from + 999)
        if (error) fail(error, setup)
        for (const r of (data ?? []) as { report_id: string }[]) m.set(r.report_id, (m.get(r.report_id) ?? 0) + 1)
        if (!data || data.length < 1000) break
      }
      return m
    },
  }
}
