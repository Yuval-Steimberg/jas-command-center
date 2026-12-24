import 'server-only'
import { z } from 'zod'
import { env } from '@/lib/env'
import { invalidate } from '../cache'
import { SourceError, scrub } from '../http'
import { notConfigured, readOnce, readSource } from '../read'
import type { SourceResult } from '../types'
import { googleAccessToken, parseServiceAccount } from '../google/auth'
import { mapColumns, newRow, parseProjects, type ColumnMap, type NewProjectInput, type UrbanProject } from '@/lib/urban/model'

/**
 * The urban renewal sheet, read and appended through the Google Sheets API.
 * The sheet is the only copy of the data: nothing is stored here, a read is
 * cached for two minutes, and adding a project writes a row to the sheet.
 */

const SCOPE = 'https://www.googleapis.com/auth/spreadsheets'
const API = 'https://sheets.googleapis.com/v4/spreadsheets'
const CACHE_KEY = 'urban:sheet'

export interface UrbanSheet {
  projects: UrbanProject[]
  map: ColumnMap
  /** The sheet's own address, for "open the sheet". */
  url: string
  tab: string
}

const values = z.object({ values: z.array(z.array(z.union([z.string(), z.number(), z.boolean()]))).optional() })

/** A1 range for a whole tab; the tab name is quoted (it has spaces and Hebrew). */
export const tabRange = (tab: string, cells = 'A:AZ') => `'${tab.replace(/'/g, "''")}'!${cells}`

async function bearer(): Promise<string> {
  const raw = env().urban.serviceAccount!
  let sa
  try {
    sa = parseServiceAccount(raw)
  } catch {
    throw new SourceError('GOOGLE_SERVICE_ACCOUNT_JSON is not a service-account key file (needs client_email and private_key)', null, null)
  }
  return googleAccessToken(sa, SCOPE)
}

async function sheetsFetch(path: string, init: { method?: 'GET' | 'POST'; body?: unknown } = {}) {
  const started = performance.now()
  const res = await fetch(`${API}/${path}`, {
    method: init.method ?? 'GET',
    headers: { authorization: `Bearer ${await bearer()}`, ...(init.body ? { 'content-type': 'application/json' } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(15_000),
    cache: 'no-store',
  })
  const latencyMs = Math.round(performance.now() - started)
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } }
  if (!res.ok) {
    const msg = data.error?.message ?? 'request failed'
    const apiOff = /has not been used|is disabled/i.test(msg)
    const hint = res.status === 403 && !apiOff ? ' (share the sheet with the service account email as an Editor)' : res.status === 404 ? ' (URBAN_SHEET_ID is not a sheet this account can see)' : ''
    throw new SourceError(scrub(`Google Sheets HTTP ${res.status}: ${msg}${hint}`), res.status, latencyMs)
  }
  return { data, latencyMs }
}

async function load(): Promise<{ data: UrbanSheet; latencyMs: number }> {
  const { sheetId, tab } = env().urban
  // Unformatted: a real date comes as its serial number, a typed "5-26" as the text, a count as a number.
  const q = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER', majorDimension: 'ROWS' })
  const { data, latencyMs } = await sheetsFetch(`${encodeURIComponent(sheetId)}/values/${encodeURIComponent(tabRange(tab))}?${q}`)
  const parsed = values.safeParse(data)
  if (!parsed.success) throw new SourceError('Google Sheets answered in an unexpected shape', null, latencyMs)
  const rows = parsed.data.values ?? []
  if (!rows.length) throw new SourceError(`The tab "${tab}" is empty or does not exist`, null, latencyMs)
  const map = mapColumns(rows.map((r) => r.map((c) => String(c ?? ''))))
  if (map.fields.developer === undefined) throw new SourceError(`No developer column (שם היזם) in the header row of "${tab}"`, null, latencyMs)
  return { data: { projects: parseProjects(rows, map), map, url: `https://docs.google.com/spreadsheets/d/${sheetId}/edit`, tab }, latencyMs }
}

function missing(): string[] {
  return env().urban.serviceAccount ? [] : ['GOOGLE_SERVICE_ACCOUNT_JSON']
}

export async function getUrbanSheet(): Promise<SourceResult<UrbanSheet>> {
  const m = missing()
  if (m.length) return notConfigured(m, 'A Google service account that the sheet is shared with')
  return readSource(CACHE_KEY, 2 * 60_000, `Google Sheet ${env().urban.tab}`, load)
}

/** "Refresh from the sheet": a fresh read, never served from the cache. */
export async function refreshUrbanSheet(): Promise<SourceResult<UrbanSheet>> {
  const m = missing()
  if (m.length) return notConfigured(m)
  const r = await readOnce(CACHE_KEY, `Google Sheet ${env().urban.tab}`, load)
  return r
}

/**
 * Append one row. The column layout is read fresh first, so a column someone
 * moved a minute ago still gets the right value. `INSERT_ROWS` adds a row
 * after the sheet's table and never overwrites one.
 */
export async function appendUrbanRow(input: NewProjectInput): Promise<{ row: number | null }> {
  const m = missing()
  if (m.length) throw new SourceError(`Not configured: ${m.join(', ')}`, null, null)
  const { sheetId, tab } = env().urban
  const fresh = await load()
  const row = newRow(fresh.data.map, input)
  const q = new URLSearchParams({ valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS' })
  const { data } = await sheetsFetch(`${encodeURIComponent(sheetId)}/values/${encodeURIComponent(tabRange(tab))}:append?${q}`, {
    method: 'POST',
    body: { majorDimension: 'ROWS', values: [row] },
  })
  invalidate(CACHE_KEY)
  const range = (data as { updates?: { updatedRange?: string } }).updates?.updatedRange ?? ''
  const n = /![A-Z]+(\d+)/.exec(range)?.[1]
  return { row: n ? Number(n) : null }
}
