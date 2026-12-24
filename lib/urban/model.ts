/**
 * Urban renewal (פינוי־בינוי) projects where JAS proposes selective
 * dismantling, read from the owner's Google Sheet, tab "לפי מועד מכתב פינוי".
 * Pure: the sheet's rows in, projects, plan, near-term and tasks out. The
 * sheet stays the only place the data lives; nothing here is stored.
 *
 * Columns are found by their HEADER text, never by position, because a sheet
 * someone edits by hand gains and loses columns. The one exception is the
 * owner's own instruction that the eviction-letter date is column J: it is
 * used only when no header names that date.
 */
import { addDays, israelDate, type LocalDate } from '@/lib/time'

export const FIELDS = ['developer', 'project', 'city', 'apartmentsTotal', 'apartments', 'status', 'letterDate', 'evacuationDate', 'greenConsultant', 'standardsInstitute'] as const
export type Field = (typeof FIELDS)[number]

export const FIELD_LABELS: Record<Field, string> = {
  developer: 'יזם',
  project: 'כתובת / פרויקט',
  city: 'עיר',
  apartmentsTotal: 'מספר דירות',
  apartments: 'דירות בפועל',
  status: 'סטטוס',
  letterDate: 'מועד מכתב פינוי',
  evacuationDate: 'מועד פינוי הדירות',
  greenConsultant: 'ייעוץ לבנייה ירוקה',
  standardsInstitute: 'מכון התקנים / התעדה',
}

/**
 * Header words per field, checked in this order (the first field whose words
 * all appear in a header takes it). Normalised: geresh, quotes, punctuation
 * and spaces ignored, so "מס' דירות בפועל" and "מספר דירות (בפועל)" both match.
 */
const HEADER_RULES: { field: Field; all: string[][] }[] = [
  { field: 'letterDate', all: [['מכתב', 'פינוי']] },
  { field: 'evacuationDate', all: [['מועד', 'פינוי', 'דירות'], ['תאריך', 'פינוי', 'דירות'], ['מועד', 'פינוי'], ['תאריך', 'פינוי']] },
  // The live sheet (2026-12-24): D "מספר דירות", E "יבפועל - לפי החוזה " (sic). The owner asks for the ACTUAL count = E.
  { field: 'apartments', all: [['בפועל'], ['לפי', 'החוזה']] },
  { field: 'apartmentsTotal', all: [['מספר', 'דירות'], ['דירות']] },
  // N "יועץ בניה ירןוקה" (sic), O "מכון התעדה": matched on the words that survived the typing.
  { field: 'greenConsultant', all: [['בנייה', 'ירוקה'], ['בניה', 'ירוקה'], ['ירוקה'], ['יועץ', 'בניה'], ['ייעוץ', 'בנייה'], ['יועץ']] },
  { field: 'standardsInstitute', all: [['מכון', 'תקנים'], ['מכון', 'התקנים'], ['מכון', 'התעדה'], ['מכון']] },
  { field: 'developer', all: [['יזם'], ['חברה', 'יזמית'], ['יזמית']] },
  { field: 'city', all: [['עיר'], ['ישוב'], ['יישוב']] },
  { field: 'status', all: [['סטטוס'], ['מצב']] },
  // The sheet has no project-name column: a project is named by its address.
  { field: 'project', all: [['שם', 'פרויקט'], ['פרויקט'], ['שם', 'מתחם'], ['מתחם'], ['כתובת']] },
]

/** Column J = index 9 (the owner: "מועד מכתב הפינוי (עמודה J)"). */
export const LETTER_DATE_FALLBACK_COLUMN = 9

const norm = (s: string) =>
  s
    .replace(/[\u0591-\u05C7]/g, '') // niqqud
    .replace(/["'׳״`.,:;()\[\]\-_/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

const words = (s: string) => new Set(norm(s).split(' ').map((w) => w.replace(/^[והבלמש](?=[\u05D0-\u05EA]{3,})/, '')))

function headerMatches(header: string, need: string[]): boolean {
  const n = norm(header)
  const ws = words(header)
  return need.every((w) => ws.has(w) || n.includes(w))
}

export interface ColumnMap {
  /** Index of the header row in the sheet (0-based). */
  headerRow: number
  headers: string[]
  fields: Partial<Record<Field, number>>
  /** Every other non-empty header: shown on the project page, internal by default. */
  extra: { index: number; header: string }[]
  /** True when the letter date came from column J because no header named it. */
  letterDateFromFallback: boolean
}

/** The header row is the first of the first 10 rows that names a developer or a project. */
export function findHeaderRow(rows: string[][]): number {
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const r = rows[i] ?? []
    if (r.some((c) => headerMatches(c, ['יזם']) || headerMatches(c, ['פרויקט']))) return i
  }
  return 0
}

export function mapColumns(rows: string[][]): ColumnMap {
  const headerRow = findHeaderRow(rows)
  const headers = (rows[headerRow] ?? []).map((h) => String(h ?? '').trim())
  const fields: Partial<Record<Field, number>> = {}
  const taken = new Set<number>()
  for (const rule of HEADER_RULES) {
    if (fields[rule.field] !== undefined) continue
    for (const need of rule.all) {
      const i = headers.findIndex((h, idx) => h && !taken.has(idx) && headerMatches(h, need))
      if (i >= 0) {
        fields[rule.field] = i
        taken.add(i)
        break
      }
    }
  }
  let letterDateFromFallback = false
  if (fields.letterDate === undefined && headers.length > LETTER_DATE_FALLBACK_COLUMN && !taken.has(LETTER_DATE_FALLBACK_COLUMN)) {
    fields.letterDate = LETTER_DATE_FALLBACK_COLUMN
    taken.add(LETTER_DATE_FALLBACK_COLUMN)
    letterDateFromFallback = true
  }
  const extra = headers.map((header, index) => ({ index, header })).filter((h) => h.header && !taken.has(h.index))
  return { headerRow, headers, fields, extra, letterDateFromFallback }
}

// ── Dates ─────────────────────────────────────────────────────────────────────

/**
 * A planning date as the sheet states it. A cell that says "Q2 2027" or "2027"
 * is not turned into a day: `precision` keeps how much is known, and `from`
 * / `to` the span it covers (inclusive).
 */
export interface PlanDate {
  precision: 'day' | 'month' | 'quarter' | 'half' | 'year'
  from: LocalDate
  to: LocalDate
  /** What the cell said. */
  raw: string
}

const HE_MONTHS: Record<string, number> = {
  ינואר: 1, פברואר: 2, מרץ: 3, מרס: 3, אפריל: 4, מאי: 5, יוני: 6, יולי: 7, אוגוסט: 8, ספטמבר: 9, אוקטובר: 10, נובמבר: 11, דצמבר: 12,
}
const EN_MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }
const ORDINAL: Record<string, number> = { ראשון: 1, א: 1, שני: 2, ב: 2, שלישי: 3, ג: 3, רביעי: 4, ד: 4 }

const pad = (n: number) => String(n).padStart(2, '0')
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()
const fullYear = (y: number) => (y < 100 ? 2000 + y : y)
const validYear = (y: number) => y >= 2000 && y <= 2100

function monthSpan(y: number, m1: number, m2: number, precision: PlanDate['precision'], raw: string): PlanDate {
  return { precision, from: `${y}-${pad(m1)}-01`, to: `${y}-${pad(m2)}-${pad(lastDay(y, m2))}`, raw }
}

/** Google Sheets serial day number (days since 1899-12-30). */
function fromSerial(n: number, raw: string): PlanDate | null {
  if (!Number.isFinite(n) || n < 36526 || n > 73050) return null // 2000-01-01 … 2100-01-01
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86_400_000).toISOString().slice(0, 10)
  return { precision: 'day', from: d, to: d, raw }
}

export function parsePlanDate(value: unknown): PlanDate | null {
  if (value == null) return null
  if (typeof value === 'number') {
    // The sheet writes a bare year ("2027") in the date columns.
    if (Number.isInteger(value) && validYear(value)) return monthSpan(value, 1, 12, 'year', String(value))
    const d = fromSerial(value, String(value))
    // A real date on the 1st is how Sheets stores a typed month ("1/27" → 01/01/2027): read it as the month.
    return d && d.from.endsWith('-01') ? monthSpan(Number(d.from.slice(0, 4)), Number(d.from.slice(5, 7)), Number(d.from.slice(5, 7)), 'month', d.raw) : d
  }
  const raw = String(value).trim()
  if (!raw) return null
  const s = raw.replace(/[\u0591-\u05C7]/g, '').replace(/[׳״'"]/g, '').toLowerCase()

  // dd/mm/yyyy, dd.mm.yy, dd-mm-yyyy
  let m = /(?:^|\D)(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})(?!\d)/.exec(s)
  if (m) {
    const d = Number(m[1]), mo = Number(m[2]), y = fullYear(Number(m[3]))
    if (validYear(y) && mo >= 1 && mo <= 12 && d >= 1 && d <= lastDay(y, mo)) {
      const day = `${y}-${pad(mo)}-${pad(d)}`
      return { precision: 'day', from: day, to: day, raw }
    }
  }
  // yyyy-mm-dd
  m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s)
  if (m) {
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3])
    if (validYear(y) && mo >= 1 && mo <= 12 && d >= 1 && d <= lastDay(y, mo)) {
      const day = `${y}-${pad(mo)}-${pad(d)}`
      return { precision: 'day', from: day, to: day, raw }
    }
  }
  // A bare serial typed as text.
  if (/^\d{5}(\.\d+)?$/.test(s)) return parsePlanDate(Number(s))

  const yearM = /(?:^|\D)(20\d{2})(?!\d)/.exec(s) ?? /(?:^|[^\d/.])(\d{2})$/.exec(s)
  const year = yearM ? fullYear(Number(yearM[1])) : null

  // Q2 2027, Q2/27, רבעון 2 2027, רבעון שני 2027, ר2 2027
  m = /(?:q|רבעון|ר)\s*([1-4])/.exec(s) ?? /רבעון\s*(ראשון|שני|שלישי|רביעי|א|ב|ג|ד)(?=\s|$|\d)/.exec(s)
  if (m && year && validYear(year)) {
    const q = Number(m[1]) || ORDINAL[m[1]!]!
    return monthSpan(year, q * 3 - 2, q * 3, 'quarter', raw)
  }
  // H1 2027, חציון ראשון / מחצית שנייה
  m = /(?:h|חציון|מחצית)\s*([12]|ראשון|ראשונה|שני|שנייה|שניה)/.exec(s)
  if (m && year && validYear(year)) {
    const h = m[1] === '1' || m[1]!.startsWith('ראשו') ? 1 : 2
    return monthSpan(year, h === 1 ? 1 : 7, h === 1 ? 6 : 12, 'half', raw)
  }
  // ינואר 2027, Jan 2027
  for (const [name, mo] of Object.entries(HE_MONTHS)) {
    if (s.includes(name) && year && validYear(year)) return monthSpan(year, mo, mo, 'month', raw)
  }
  for (const [name, mo] of Object.entries(EN_MONTHS)) {
    if (new RegExp(`\\b${name}`).test(s) && year && validYear(year)) return monthSpan(year, mo, mo, 'month', raw)
  }
  // mm/yyyy, mm.yy
  m = /(?:^|\D)(\d{1,2})[./-](\d{4}|\d{2})(?!\d)/.exec(s)
  if (m) {
    const mo = Number(m[1]), y = fullYear(Number(m[2]))
    if (validYear(y) && mo >= 1 && mo <= 12) return monthSpan(y, mo, mo, 'month', raw)
  }
  // תחילת / אמצע / סוף 2027
  if (year && validYear(year)) {
    if (/תחילת|early|begin/.test(s)) return monthSpan(year, 1, 4, 'half', raw)
    if (/אמצע|mid/.test(s)) return monthSpan(year, 5, 8, 'half', raw)
    if (/סוף|late|end/.test(s)) return monthSpan(year, 9, 12, 'half', raw)
    if (/^\D*20\d{2}\D*$/.test(s)) return monthSpan(year, 1, 12, 'year', raw)
  }
  return null
}

const HE_MONTH_NAMES = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר']

export const monthKey = (d: LocalDate) => d.slice(0, 7)
export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return `${HE_MONTH_NAMES[(m ?? 1) - 1]} ${y}`
}

export function formatPlanDate(p: PlanDate | null): string {
  if (!p) return 'טרם נקבע'
  const [y, m, d] = p.from.split('-')
  switch (p.precision) {
    case 'day':
      return `${d}/${m}/${y}`
    case 'month':
      return monthLabel(monthKey(p.from))
    case 'quarter':
      return `רבעון ${Math.ceil(Number(m) / 3)} ${y}`
    case 'half':
      return p.raw
    case 'year':
      return `${y} (ללא חודש)`
  }
}

// ── Projects ──────────────────────────────────────────────────────────────────

export interface UrbanProject {
  /** Stable within one read: the sheet row number (1-based, as the sheet shows it). */
  row: number
  developer: string
  /** As written in the sheet (its address column); may be empty. */
  project: string
  /** What to call it on screen: the address, else "<city>, ללא כתובת". */
  label: string
  /**
   * A row is a project when it names a place, apartments or a date. A row
   * that names only a developer (with a status and notes) is the
   * relationship with that developer, not a project: the live sheet has 20+.
   */
  isProject: boolean
  /** The city as written, and as compared ("תא" = "תל אביב"). */
  city: string
  /** As written; `apartmentsCount` when it is a number. Actual = by contract (column E). */
  apartments: string
  apartmentsCount: number | null
  apartmentsTotal: string
  apartmentsTotalCount: number | null
  status: string
  letterDate: PlanDate | null
  /** The letter cell's text when it is there but is not a date we can read ("בהמתנה להיתר"). */
  letterNote: string | null
  evacuationDate: PlanDate | null
  evacuationNote: string | null
  greenConsultant: string
  standardsInstitute: string
  /** Every other column, by header. Internal: shown only with `urban:internal`. */
  internal: { header: string; value: string }[]
}

const cellText = (v: unknown) => (v == null ? '' : typeof v === 'number' && Number.isInteger(v) ? String(v) : String(v).trim())

/** Cells that say "we do not know" are empty for every purpose but the notes. */
const UNKNOWN = /^(לא\s*ידוע|לא\s*צו?וי?ין|טרם\s*(נקבע|ידוע)|אין|-+|\?)$/

/** City spellings the sheet uses for the same place. */
const CITY_ALIASES: Record<string, string> = { תא: 'תל אביב', 'תל אביב יפו': 'תל אביב', 'תל-אביב': 'תל אביב', פת: 'פתח תקווה', 'פתח תקוה': 'פתח תקווה', רג: 'רמת גן' }

export function canonicalCity(city: string): string {
  const n = norm(city).replace(/\s+/g, ' ')
  return CITY_ALIASES[n] ?? CITY_ALIASES[n.replace(/\s/g, '')] ?? city.trim().replace(/\s+/g, ' ')
}

function count(v: string): number | null {
  const m = /^\s*(\d{1,3}(?:,\d{3})+|\d+)\s*$/.exec(v)
  return m ? Number(m[1]!.replace(/,/g, '')) : null
}

/**
 * Rows → projects. A row with neither a developer nor a project is skipped
 * (blank lines, section titles). A row that names a developer and no project
 * is a developer with no project yet, and is kept: that is how a new
 * developer is added (see `newRow`).
 */
export function parseProjects(rows: unknown[][], map: ColumnMap = mapColumns(rows.map((r) => r.map(cellText)))): UrbanProject[] {
  const f = map.fields
  const at = (r: unknown[], k: Field) => (f[k] === undefined ? '' : cellText(r[f[k]!]))
  const raw = (r: unknown[], k: Field) => (f[k] === undefined ? undefined : r[f[k]!])
  const out: UrbanProject[] = []
  for (let i = map.headerRow + 1; i < rows.length; i++) {
    const r = rows[i] ?? []
    const developer = at(r, 'developer').replace(/\s+/g, ' ')
    const project = at(r, 'project')
    const city = canonicalCity(at(r, 'city'))
    if (!developer && !project) continue
    const letterDate = parsePlanDate(raw(r, 'letterDate'))
    const evacuationDate = parsePlanDate(raw(r, 'evacuationDate'))
    const apartments = at(r, 'apartments')
    const apartmentsTotal = at(r, 'apartmentsTotal')
    const place = UNKNOWN.test(project) ? '' : project
    const isProject = !!(place || count(apartments) || count(apartmentsTotal) || letterDate || evacuationDate)
    out.push({
      row: i + 1,
      developer,
      project,
      label: place || (city ? `${city}, ללא כתובת` : 'ללא כתובת'),
      isProject,
      city,
      apartments,
      apartmentsCount: count(apartments),
      apartmentsTotal,
      apartmentsTotalCount: count(apartmentsTotal),
      status: at(r, 'status'),
      letterDate,
      letterNote: !letterDate && at(r, 'letterDate') && !UNKNOWN.test(at(r, 'letterDate')) ? at(r, 'letterDate') : null,
      evacuationDate,
      evacuationNote: !evacuationDate && at(r, 'evacuationDate') && !UNKNOWN.test(at(r, 'evacuationDate')) ? at(r, 'evacuationDate') : null,
      greenConsultant: at(r, 'greenConsultant'),
      standardsInstitute: at(r, 'standardsInstitute'),
      internal: map.extra.map((e) => ({ header: e.header, value: cellText(r[e.index]) })).filter((e) => e.value),
    })
  }
  return out
}

/** Developer names compared without spaces, punctuation or case: "קבוצת  יובלים" = "קבוצת יובלים". */
export const developerKey = (name: string) => norm(name).replace(/\s/g, '')

/** What a person may see. Without `internal`, the extra columns are emptied before anything is rendered. */
export function visibleProject(p: UrbanProject, internal: boolean): UrbanProject {
  return internal ? p : { ...p, internal: [] }
}

// ── Filters ───────────────────────────────────────────────────────────────────

export interface UrbanFilter {
  developer?: string
  city?: string
  status?: string
  /** YYYY-MM: projects whose eviction letter falls in (or spans) that month. `none` = no date yet. */
  month?: string
}

const sameText = (a: string, b: string) => norm(a) === norm(b)

export function overlapsMonth(p: PlanDate, key: string): boolean {
  return monthKey(p.from) <= key && key <= monthKey(p.to)
}

export function matchesFilter(p: UrbanProject, f: UrbanFilter): boolean {
  if (f.developer && developerKey(p.developer) !== developerKey(f.developer)) return false
  if (f.city && !sameText(p.city, canonicalCity(f.city))) return false
  if (f.status && !sameText(p.status, f.status)) return false
  if (f.month) {
    if (f.month === 'none') return !p.letterDate
    if (!p.letterDate || !overlapsMonth(p.letterDate, f.month)) return false
  }
  return true
}

/** The distinct values a filter can offer, in Hebrew alphabetical order. */
export function filterOptions(projects: UrbanProject[]) {
  const distinct = (vals: string[]) => {
    const seen = new Map<string, string>()
    for (const v of vals) if (v && !seen.has(norm(v))) seen.set(norm(v), v)
    return [...seen.values()].sort((a, b) => a.localeCompare(b, 'he'))
  }
  const months = new Set<string>()
  for (const p of projects) if (p.letterDate && p.letterDate.precision !== 'year' && p.letterDate.precision !== 'half') months.add(monthKey(p.letterDate.from))
  return {
    developers: distinct(projects.map((p) => p.developer)),
    cities: distinct(projects.map((p) => p.city)),
    statuses: distinct(projects.map((p) => p.status)),
    months: [...months].sort(),
  }
}

// ── Views ─────────────────────────────────────────────────────────────────────

export interface DeveloperGroup {
  developer: string
  projects: UrbanProject[]
  apartments: number
  /** Rows about the developer itself (no project): their status and, internally, notes. */
  relationship: UrbanProject[]
}

/** כל היזמים: every developer once (the same name written twice is one developer), each with all of their projects. */
export function byDeveloper(projects: UrbanProject[]): DeveloperGroup[] {
  const groups = new Map<string, DeveloperGroup>()
  for (const p of projects) {
    const name = p.developer || 'ללא יזם'
    const key = p.developer ? developerKey(p.developer) : ''
    const g = groups.get(key) ?? { developer: name, projects: [], apartments: 0, relationship: [] }
    if (p.isProject) {
      g.projects.push(p)
      g.apartments += p.apartmentsCount ?? p.apartmentsTotalCount ?? 0
    } else g.relationship.push(p)
    groups.set(key, g)
  }
  return [...groups.values()]
    .map((g) => ({ ...g, projects: sortByLetter(g.projects) }))
    .sort((a, b) => (a.developer === 'ללא יזם' ? 1 : b.developer === 'ללא יזם' ? -1 : a.developer.localeCompare(b.developer, 'he')))
}

/** Rows that are projects (a developer-only row is not a project). */
export const onlyProjects = (ps: UrbanProject[]) => ps.filter((p) => p.isProject)

/** Earliest letter first; within a date, by developer then project; no date last, in sheet order. */
export function sortByLetter(ps: UrbanProject[]): UrbanProject[] {
  return [...ps].sort((a, b) => {
    if (!a.letterDate || !b.letterDate) return a.letterDate ? -1 : b.letterDate ? 1 : a.row - b.row
    return a.letterDate.from.localeCompare(b.letterDate.from) || a.letterDate.to.localeCompare(b.letterDate.to) || a.developer.localeCompare(b.developer, 'he') || a.label.localeCompare(b.label, 'he')
  })
}

export interface PlanSection {
  /** YYYY-MM for a month; `q:2027-2`, `h:…`, `y:2027` for a coarser date; `none` for no date. */
  key: string
  label: string
  /** True for a section whose projects have no exact month. */
  approximate: boolean
  past: boolean
  projects: UrbanProject[]
}

/**
 * תוכנית עבודה שנתית: chronological by eviction-letter date, one section per
 * month. A date the sheet gives only as a quarter, half or year gets its own
 * section, placed after the last month it covers (it is not pinned to a month
 * it may not be in). No date at all: one section at the very end.
 */
export function annualPlan(projects: UrbanProject[], today: LocalDate = israelDate()): PlanSection[] {
  const sections = new Map<string, PlanSection & { sortKey: string }>()
  const thisMonth = monthKey(today)
  for (const p of sortByLetter(onlyProjects(projects))) {
    const d = p.letterDate
    let key: string, label: string, sortKey: string, approximate = false
    if (!d) {
      key = 'none'
      label = 'מועד מכתב פינוי טרם ידוע'
      sortKey = '9999-99-z'
    } else if (d.precision === 'day' || d.precision === 'month') {
      key = monthKey(d.from)
      label = monthLabel(key)
      sortKey = `${key}-a`
    } else {
      approximate = true
      key = `${d.precision[0]}:${d.from}:${d.to}`
      label = d.precision === 'quarter' ? `${formatPlanDate(d)}, ללא חודש מדויק` : d.precision === 'year' ? `${d.from.slice(0, 4)}, ללא חודש מדויק` : `${d.raw}, ללא חודש מדויק`
      sortKey = `${monthKey(d.to)}-b-${d.from}`
    }
    const s = sections.get(key) ?? { key, label, approximate, past: d ? monthKey(d.to) < thisMonth : false, projects: [], sortKey }
    s.projects.push(p)
    sections.set(key, s)
  }
  return [...sections.values()].sort((a, b) => a.sortKey.localeCompare(b.sortKey)).map(({ sortKey: _s, ...s }) => s)
}

/** Add whole months to a day, clamping to the month's end (31 Jan + 1 = 28/29 Feb). */
export function addMonths(d: LocalDate, n: number): LocalDate {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number]
  const total = y * 12 + (m - 1) + n
  const ny = Math.floor(total / 12), nm = (total % 12) + 1
  return `${ny}-${pad(nm)}-${pad(Math.min(day, lastDay(ny, nm)))}`
}

export const HORIZONS = [1, 2, 3] as const
export type Horizon = (typeof HORIZONS)[number]

export interface NearItem {
  project: UrbanProject
  /** The letter date is a span (a quarter, a year) that only overlaps the window. */
  approximate: boolean
}

/**
 * תכנון לטווח הקרוב: projects whose eviction letter is expected from today
 * up to N months ahead. A coarse date counts when its span overlaps the
 * window, flagged, so a "Q1" project is not missed and not passed off as exact.
 */
export function nearTerm(projects: UrbanProject[], months: Horizon, today: LocalDate = israelDate()): NearItem[] {
  const end = addMonths(today, months)
  return sortByLetter(onlyProjects(projects))
    .filter((p) => p.letterDate && p.letterDate.to >= today && p.letterDate.from <= end)
    .map((p) => ({ project: p, approximate: p.letterDate!.precision !== 'day' }))
}

export type TaskKind = 'letter_soon' | 'evacuation_soon' | 'letter_next'

export interface UrbanTask {
  kind: TaskKind
  project: UrbanProject
  /** The date the task is about. */
  date: PlanDate
  approximate: boolean
  /** What to do, in Hebrew. A suggestion worded from the dates, never a rule the sheet does not state. */
  title: string
}

export const TASK_TEXT: Record<TaskKind, string> = {
  letter_soon: 'מכתב פינוי צפוי בחודש הקרוב: לפנות ליזם ולתאם את מיפוי הדירות',
  evacuation_soon: 'פינוי הדירות בחודש הקרוב: לסיים את המיפוי ולתאם את הפירוק הסלקטיבי',
  letter_next: 'מכתב פינוי בעוד כחודשיים: להתחיל קשר עם היזם',
}

export interface TaskGroup {
  developer: string
  tasks: UrbanTask[]
}

/**
 * משימות קרובות: what needs handling in the coming month, from the dates only.
 * - the letter falls in the next month → coordinate mapping with the developer
 * - the apartments are vacated in the next month → finish mapping, schedule dismantling
 * - the letter falls in the month after → open contact with the developer
 * Grouped by developer, so one call covers several projects.
 */
export function upcomingTasks(projects: UrbanProject[], today: LocalDate = israelDate()): TaskGroup[] {
  const in1 = addMonths(today, 1)
  const in2 = addMonths(today, 2)
  // Only a day or a month makes a task: "2027" overlaps every coming month and would bury the real ones.
  const within = (d: PlanDate | null, from: LocalDate, to: LocalDate) => !!d && (d.precision === 'day' || d.precision === 'month') && d.to >= from && d.from <= to
  const tasks: UrbanTask[] = []
  for (const p of onlyProjects(projects).filter((p) => !isClosed(p.status))) {
    const mk = (kind: TaskKind, date: PlanDate) => tasks.push({ kind, project: p, date, approximate: date.precision !== 'day', title: TASK_TEXT[kind] })
    if (within(p.letterDate, today, in1)) mk('letter_soon', p.letterDate!)
    else if (within(p.letterDate, addDays(in1, 1), in2)) mk('letter_next', p.letterDate!)
    if (within(p.evacuationDate, today, in1)) mk('evacuation_soon', p.evacuationDate!)
  }
  const order: Record<TaskKind, number> = { evacuation_soon: 0, letter_soon: 1, letter_next: 2 }
  const groups = new Map<string, TaskGroup>()
  for (const t of tasks.sort((a, b) => a.date.from.localeCompare(b.date.from) || order[a.kind] - order[b.kind])) {
    const key = developerKey(t.project.developer)
    const g = groups.get(key) ?? { developer: t.project.developer || 'ללא יזם', tasks: [] }
    g.tasks.push(t)
    groups.set(key, g)
  }
  return [...groups.values()]
}

/**
 * A status that ends the work: done ("בוצע") or declined ("לא מעוניינים").
 * Such a project still shows in every list; it only never becomes a task.
 */
export function isClosed(status: string): boolean {
  const n = norm(status)
  return /^בוצע/.test(n) || /לא מעוניינ/.test(n) || /^בוטל/.test(n)
}

// ── Writing a new row ─────────────────────────────────────────────────────────

export type NewProjectInput = Partial<Record<Field, string>> & {
  developer: string
  /** Internal columns, by their header exactly as the sheet has it (owner only). */
  extra?: Record<string, string>
}

/**
 * A date as the sheet writes it: a month as "M-YY" (the sheet's own "5-26"),
 * a day as DD/MM/YYYY. Anything else is kept as typed ("2027", "רבעון 2 2027").
 */
export function sheetDate(v: string): string {
  const t = v.trim()
  let m = /^(\d{4})-(\d{2})$/.exec(t)
  if (m) return `${Number(m[2])}-${m[1]!.slice(2)}`
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t)
  if (m) return `${m[3]}/${m[2]}/${m[1]}`
  return t
}

/**
 * The row to append, laid out under the sheet's OWN headers: each value goes
 * in its field's column, every other column is left empty. Written RAW, so a
 * number of apartments is sent as a number and everything else as the text
 * the sheet already uses.
 */
export function newRow(map: ColumnMap, input: NewProjectInput): (string | number)[] {
  const width = Math.max(map.headers.length, ...Object.values(map.fields).map((i) => (i ?? 0) + 1))
  const row: (string | number)[] = Array.from({ length: width }, () => '')
  for (const k of FIELDS) {
    let v = input[k]?.trim()
    const i = map.fields[k]
    if (!v || i === undefined) continue
    if (k === 'letterDate' || k === 'evacuationDate') v = sheetDate(v)
    row[i] = (k === 'apartments' || k === 'apartmentsTotal') && /^\d+$/.test(v) ? Number(v) : v
  }
  for (const [header, value] of Object.entries(input.extra ?? {})) {
    const col = map.extra.find((e) => e.header === header)
    if (col && value.trim()) row[col.index] = value.trim()
  }
  return row
}

/** Fields the form asks for that the sheet has no column for (so they would be lost). */
export function missingColumns(map: ColumnMap, input: NewProjectInput): Field[] {
  return FIELDS.filter((k) => input[k]?.trim() && map.fields[k] === undefined)
}

/** A1 column letter for a 0-based index (9 → J). */
export function columnLetter(i: number): string {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}
