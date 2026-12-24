import { describe, expect, it } from 'vitest'
import {
  annualPlan,
  byDeveloper,
  columnLetter,
  filterOptions,
  formatPlanDate,
  mapColumns,
  matchesFilter,
  nearTerm,
  newRow,
  parsePlanDate,
  parseProjects,
  sheetDate,
  upcomingTasks,
  visibleProject,
} from '@/lib/urban/model'

/**
 * The live sheet's header row, verbatim (typos included: "יבפועל", "ירןוקה"),
 * and rows in the shapes the Sheets API returns with UNFORMATTED_VALUE +
 * SERIAL_NUMBER: typed "5-26" as text, a real date as a serial, a bare year as
 * a number. Names and figures are made up.
 */
const HEADER = ['שם היזם', 'עיר', 'כתובת', 'מספר דירות', 'יבפועל - לפי החוזה ', 'עלות לדירה', 'סה"כ הכנסות', 'סטטוס', 'אחריות', 'מועד מכתב פינוי', 'מועד פינוי בפועל ', 'מועד תשלום משועק', 'הערות ', 'יועץ בניה ירןוקה', 'מכון התעדה']
const serial = (iso: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000)
const ROWS: unknown[][] = [
  HEADER,
  ['יזם א', 'גבעתיים', 'הרצל 1', 100, 35, 2000, 70000, 'בוצע', 'יעל', '5-26', '8-26', 2026, 'בוצע'],
  ['יזם ב', 'תא ', 'אלנבי 5', 16, '', 1400, 22400, 'בביצוע', 'יעל', '12-26', '3-27', 'לא ידוע', 'נדחה'],
  ['יזם ג', 'ירושלים ', 'שער 2', 32, 32, 2000, 64000, 'נשלח מכתב פינוי ', 'יעל', serial('2027-01-01'), serial('2027-03-01')],
  ['יזם ב', 'תל אביב', '', 96, 96, 1000, 96000, 'חתום', 'יעל', '2-27', 2027, 2027, '', 'ירוק בע"מ', 'מכון X'],
  ['יזם ד', 'רמת גן ', 'הראה', '', 55, 1600, 88000, 'חתום', 'יעל', serial('2027-04-15'), serial('2027-07-27')],
  ['יזם ה', 'תל אביב', 'לא צוין', '', '', '', '', 'חתום', 'יעל', '1-28', 2027],
  ['יזם ו', '', '', '', '', '', '', 'לא מעוניינים', 'יעל', '', '', 'לא ידוע', 'לא חוזרים אליי'],
  ['יזם ז', 'חיפה', '', 4, 4, 2000, 8000, 'לא מעוניינים', 'יעל', '1-27'],
  [],
  ['יזם ג ', 'חולון', 'קוגל 12', '', 69, 1600, 110400, 'חתום', 'יעל', '3-27', serial('2027-06-30')],
]
const TODAY = '2026-12-24'

describe('columns are found by header text', () => {
  const map = mapColumns(ROWS.map((r) => r.map(String)))
  it('maps every field of the live sheet, typos included', () => {
    expect(map.fields).toEqual({ developer: 0, city: 1, project: 2, apartmentsTotal: 3, apartments: 4, status: 7, letterDate: 9, evacuationDate: 10, greenConsultant: 13, standardsInstitute: 14 })
    expect(columnLetter(map.fields.letterDate!)).toBe('J')
    expect(map.letterDateFromFallback).toBe(false)
  })
  it('everything else is internal: price, income, responsibility, payment date, notes', () => {
    expect(map.extra.map((e) => e.header)).toEqual(['עלות לדירה', 'סה"כ הכנסות', 'אחריות', 'מועד תשלום משועק', 'הערות'])
  })
  it('falls back to column J only when no header names the letter date', () => {
    const h = HEADER.map((x) => (x === 'מועד מכתב פינוי' ? 'תאריך' : x))
    const m = mapColumns([h])
    expect(m.fields.letterDate).toBe(9)
    expect(m.letterDateFromFallback).toBe(true)
  })
  it('a moved column is still found', () => {
    const h = [...HEADER]
    ;[h[0], h[9]] = [h[9]!, h[0]!]
    expect(mapColumns([h]).fields).toMatchObject({ developer: 9, letterDate: 0 })
  })
})

describe('dates as the sheet writes them', () => {
  it('reads "M-YY" as a month, a serial as a day, a bare year as a year', () => {
    expect(parsePlanDate('5-26')).toMatchObject({ precision: 'month', from: '2026-05-01', to: '2026-05-31' })
    expect(parsePlanDate(serial('2027-04-15'))).toMatchObject({ precision: 'day', from: '2027-04-15' })
    expect(parsePlanDate(2027)).toMatchObject({ precision: 'year', from: '2027-01-01', to: '2027-12-31' })
  })
  it('a date on the 1st is a typed month (Sheets stores "1/27" as 01/01/2027)', () => {
    expect(parsePlanDate(serial('2027-01-01'))).toMatchObject({ precision: 'month', from: '2027-01-01', to: '2027-01-31' })
  })
  it('reads the other ways people write a plan date', () => {
    expect(parsePlanDate('15/04/2027')).toMatchObject({ precision: 'day', from: '2027-04-15' })
    expect(parsePlanDate('03/2027')).toMatchObject({ precision: 'month', from: '2027-03-01' })
    expect(parsePlanDate('מרץ 2027')).toMatchObject({ precision: 'month', from: '2027-03-01' })
    expect(parsePlanDate('Q2 2027')).toMatchObject({ precision: 'quarter', from: '2027-04-01', to: '2027-06-30' })
    expect(parsePlanDate('רבעון שני 2027')).toMatchObject({ precision: 'quarter', from: '2027-04-01' })
    expect(parsePlanDate('סוף 2027')).toMatchObject({ precision: 'half', from: '2027-09-01', to: '2027-12-31' })
  })
  it('anything else is no date, never a guess', () => {
    for (const v of ['לא ידוע', '', 'בהמתנה להיתר', 'כן', 12, null]) expect(parsePlanDate(v), String(v)).toBeNull()
  })
  it('writes a chosen month back the way the sheet does', () => {
    expect(sheetDate('2027-03')).toBe('3-27')
    expect(sheetDate('2027-03-15')).toBe('15/03/2027')
    expect(sheetDate('רבעון 2 2027')).toBe('רבעון 2 2027')
    expect(formatPlanDate(parsePlanDate(sheetDate('2027-03')))).toBe('מרץ 2027')
  })
})

describe('rows', () => {
  const ps = parseProjects(ROWS)
  const byRow = (n: number) => ps.find((p) => p.row === n)!
  it('skips blank rows and keeps sheet row numbers', () => {
    expect(ps.map((p) => p.row)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 11])
  })
  it('a row with only a developer is the relationship, not a project', () => {
    expect(byRow(8).isProject).toBe(false)
    expect(byRow(7).isProject).toBe(true) // "לא צוין" address, but a letter date
    expect(byRow(7).label).toBe('תל אביב, ללא כתובת')
    expect(byRow(5).label).toBe('תל אביב, ללא כתובת')
  })
  it('"תא" is Tel Aviv; spaces and "לא ידוע" are cleaned', () => {
    expect(byRow(3).city).toBe('תל אביב')
    expect(byRow(3).evacuationDate).toMatchObject({ precision: 'month', from: '2027-03-01' })
    expect(byRow(11).developer).toBe('יזם ג')
  })
  it('actual apartments are column E; D is kept as the total', () => {
    expect(byRow(2)).toMatchObject({ apartmentsCount: 35, apartmentsTotalCount: 100 })
    expect(byRow(6)).toMatchObject({ apartmentsCount: 55, apartmentsTotalCount: null })
  })
  it('internal columns are emptied for someone without urban:internal', () => {
    expect(byRow(2).internal.map((e) => e.header)).toContain('עלות לדירה')
    expect(visibleProject(byRow(2), false).internal).toEqual([])
    expect(visibleProject(byRow(2), true).internal.length).toBeGreaterThan(0)
  })
})

describe('views', () => {
  const ps = parseProjects(ROWS)
  it('developers: one entry per developer, all of their projects under it', () => {
    const g = byDeveloper(ps)
    const c = g.find((x) => x.developer === 'יזם ג')!
    expect(c.projects.map((p) => p.label)).toEqual(['שער 2', 'קוגל 12'])
    const f = g.find((x) => x.developer === 'יזם ו')!
    expect(f.projects).toEqual([])
    expect(f.relationship).toHaveLength(1)
  })

  it('annual plan: by letter month, chronological, unknown dates last', () => {
    const plan = annualPlan(ps, TODAY)
    expect(plan.map((s) => s.label)).toEqual(['מאי 2026', 'דצמבר 2026', 'ינואר 2027', 'פברואר 2027', 'מרץ 2027', 'אפריל 2027', 'ינואר 2028'])
    expect(plan[0]!.past).toBe(true)
    expect(plan[1]!.past).toBe(false)
    expect(plan.find((s) => s.label === 'ינואר 2027')!.projects.map((p) => p.developer)).toEqual(['יזם ג', 'יזם ז'])
  })

  it('a project with no letter date sits in one section at the end', () => {
    const rows = [...ROWS, ['יזם ח', 'בת ים', 'הים 3', 20, 20, '', '', 'חתום', 'יעל', '']]
    const plan = annualPlan(parseProjects(rows), TODAY)
    expect(plan.at(-1)).toMatchObject({ key: 'none', label: 'מועד מכתב פינוי טרם ידוע' })
    expect(plan.at(-1)!.projects.map((p) => p.label)).toEqual(['הים 3'])
  })

  it('a year-only letter date is its own section after that year\'s months, never pinned to January', () => {
    const rows = [HEADER, ['א', 'עיר', 'רחוב 1', 1, 1, '', '', '', '', 2027], ['ב', 'עיר', 'רחוב 2', 1, 1, '', '', '', '', '12-27'], ['ג', 'עיר', 'רחוב 3', 1, 1, '', '', '', '', '1-28']]
    const plan = annualPlan(parseProjects(rows), TODAY)
    expect(plan.map((s) => s.label)).toEqual(['דצמבר 2027', '2027, ללא חודש מדויק', 'ינואר 2028'])
    expect(plan[1]!.approximate).toBe(true)
  })

  it('near term: 1, 2 and 3 months from today, by letter date', () => {
    const labels = (h: 1 | 2 | 3) => nearTerm(ps, h, TODAY).map((i) => i.project.label)
    expect(labels(1)).toEqual(['אלנבי 5', 'שער 2', 'חיפה, ללא כתובת'])
    expect(labels(2)).toEqual(['אלנבי 5', 'שער 2', 'חיפה, ללא כתובת', 'תל אביב, ללא כתובת'])
    expect(labels(3)).toEqual([...labels(2), 'קוגל 12'])
  })

  it('tasks: letters and evacuations in the coming month, by developer; closed projects never', () => {
    const groups = upcomingTasks(ps, TODAY)
    const flat = groups.flatMap((g) => g.tasks.map((t) => `${g.developer}:${t.kind}:${t.project.label}`))
    // One developer's tasks together (one call covers both), developers in order of their first date.
    expect(flat).toEqual(['יזם ב:letter_soon:אלנבי 5', 'יזם ב:letter_next:תל אביב, ללא כתובת', 'יזם ג:letter_soon:שער 2'])
    expect(flat.some((t) => t.startsWith('יזם ז'))).toBe(false) // "לא מעוניינים"
    // A year-only evacuation date ("2027") overlaps every month and makes no task.
    expect(flat.some((t) => t.includes('evacuation_soon'))).toBe(false)
  })

  it('an evacuation in the coming month is a task', () => {
    const rows = [HEADER, ['יזם', 'עיר', 'רחוב', 10, 10, '', '', 'חתום', '', '11-26', '1-27']]
    expect(upcomingTasks(parseProjects(rows), TODAY)[0]!.tasks.map((t) => t.kind)).toEqual(['evacuation_soon'])
  })
})

describe('filters', () => {
  const ps = parseProjects(ROWS)
  it('by developer (spacing ignored), city (aliases), status and month', () => {
    expect(ps.filter((p) => matchesFilter(p, { developer: 'יזם  ג' })).map((p) => p.row)).toEqual([4, 11])
    expect(ps.filter((p) => matchesFilter(p, { city: 'תא' })).map((p) => p.row)).toEqual([3, 5, 7])
    expect(ps.filter((p) => matchesFilter(p, { status: 'חתום' })).map((p) => p.row)).toEqual([5, 6, 7, 11])
    expect(ps.filter((p) => matchesFilter(p, { month: '2027-01' })).map((p) => p.row)).toEqual([4, 9])
    expect(ps.filter((p) => matchesFilter(p, { month: 'none' })).map((p) => p.row)).toEqual([8])
  })
  it('offers each value once', () => {
    const o = filterOptions(ps)
    expect(o.cities.filter((c) => c === 'תל אביב')).toHaveLength(1)
    expect(o.developers.filter((d) => d.startsWith('יזם ג'))).toHaveLength(1)
    expect(o.months).toContain('2027-01')
  })
})

describe('a new row', () => {
  const map = mapColumns(ROWS.map((r) => r.map(String)))
  it('goes under the sheet\'s own headers, dates in the sheet\'s style, counts as numbers', () => {
    const row = newRow(map, { developer: 'יזם חדש', project: 'הגפן 4', city: 'חולון', apartments: '24', letterDate: '2027-05', extra: { 'הערות': 'פגישה ביום ראשון', 'לא קיים': 'x' } })
    expect(row).toHaveLength(HEADER.length)
    expect(row[0]).toBe('יזם חדש')
    expect(row[2]).toBe('הגפן 4')
    expect(row[4]).toBe(24)
    expect(row[9]).toBe('5-27')
    expect(row[12]).toBe('פגישה ביום ראשון')
    expect(row.filter((c) => c !== '').length).toBe(6)
  })
  it('a developer alone is a row with the name and nothing else asked', () => {
    expect(newRow(map, { developer: 'יזם בלי פרויקט' }).filter((c) => c !== '')).toEqual(['יזם בלי פרויקט'])
  })
  it('reads back as a project / a developer', () => {
    const ps = parseProjects([...ROWS, newRow(map, { developer: 'יזם חדש', project: 'הגפן 4', letterDate: '2027-05' }), newRow(map, { developer: 'יזם בלי פרויקט' })])
    expect(ps.at(-2)).toMatchObject({ isProject: true, label: 'הגפן 4', letterDate: { precision: 'month', from: '2027-05-01' } })
    expect(ps.at(-1)).toMatchObject({ isProject: false, developer: 'יזם בלי פרויקט' })
  })
})
