import { describe, expect, it } from 'vitest'
import { ROLES, can } from '@/lib/auth/rbac'
import { clampReport, isWeekStart, numbersIn, recentWeeks, reportFromForm, reportJsonSchema, ungroundedFigures, visibleTo, weekLabel, weekOf, type WeeklyRecord } from '@/lib/weekly/model'
import { memoryWeeklyStore } from '@/lib/weekly/store'
import { draftWeeklyReport, SYSTEM, type Create } from '@/lib/weekly/generate'

const report = { title: 'שבוע טוב', headline: 'היה שבוע עמוס.', sections: [{ heading: 'בחנות', items: ['מכרנו 42 פריטים'] }], figures: [{ label: 'פריטים שנמכרו', value: '42' }] }

describe('weekly summary: the week', () => {
  it('a week starts on Sunday, Israel time', () => {
    // Saturday 23:30 UTC on 26 Dec 2026 is already Sunday 27 Dec in Israel.
    expect(weekOf(new Date('2026-12-26T23:30:00Z'))).toBe('2026-12-27')
    expect(weekOf(new Date('2026-12-25T12:00:00Z'))).toBe('2026-12-20')
    expect(weekOf(new Date('2026-12-20T08:00:00Z'))).toBe('2026-12-20')
    expect(isWeekStart('2026-12-20')).toBe(true)
    expect(isWeekStart('2026-12-21')).toBe(false)
    expect(isWeekStart('20-12-2026')).toBe(false)
  })

  it('labels the week Sunday to Saturday and lists recent weeks newest first', () => {
    expect(weekLabel('2026-12-27')).toBe('27/12 – 02/01/2027')
    expect(recentWeeks(new Date('2026-12-25T12:00:00Z'), 3)).toEqual(['2026-12-20', '2026-12-13', '2026-12-06'])
  })
})

describe('weekly summary: grounding', () => {
  it('reads digits (with separators) and Hebrew number words', () => {
    expect(numbersIn('מכרנו 1,200 שקל ו-42 פריטים')).toEqual(['1200', '42'])
    expect(numbersIn('הגיעו שלושה מתנדבים ושבעה ילדים')).toEqual(['3', '7'])
  })

  it('flags a figure whose number was never said', () => {
    const r = { ...report, figures: [{ label: 'פריטים', value: '42' }, { label: 'הכנסות', value: '₪1,500' }, { label: 'מתנדבים', value: '3' }] }
    expect(ungroundedFigures(r, 'מכרנו 42 פריטים והגיעו שלושה מתנדבים')).toEqual([1])
    expect(ungroundedFigures(r, 'מכרנו 42 פריטים ב-1500 שקל, שלושה מתנדבים')).toEqual([])
  })
})

describe('weekly summary: the model answer', () => {
  it('the JSON schema is strict at every level', () => {
    const s = reportJsonSchema()
    expect(s.additionalProperties).toBe(false)
    expect(s.properties.sections.items.additionalProperties).toBe(false)
    expect(s.properties.figures.items.additionalProperties).toBe(false)
  })

  it('trims to the limits instead of refusing, drops empty parts, and refuses nothing-to-show', () => {
    const many = { title: 'x'.repeat(200), headline: 'a', sections: [{ heading: 'h', items: Array.from({ length: 40 }, (_, i) => `שורה ${i}`) }, { heading: '', items: ['x'] }, { heading: 'ריק', items: [] }], figures: [{ label: 'a', value: '' }] }
    const out = clampReport(many)!
    expect(out.title.length).toBe(80)
    expect(out.sections).toHaveLength(1)
    expect(out.sections[0]!.items).toHaveLength(20)
    expect(out.figures).toEqual([])
    expect(clampReport({ title: 'x', headline: '', sections: [], figures: [] })).toBeNull()
    expect(clampReport('nope')).toBeNull()
  })
})

describe('weekly summary: the edit form', () => {
  it('turns numbered fields into a report; one line per bullet, bullet marks dropped, empty sections removed', () => {
    const out = reportFromForm({ title: ' כותרת ', headline: '', 's0.heading': 'בחנות', 's0.items': '- מכרנו\n\n• החזרנו\n', 's1.heading': '', 's1.items': '', 's2.heading': 'תודות', 's2.items': 'לדפנה', 'f0.label': 'פריטים', 'f0.value': '42' })
    expect(out).toEqual({ ok: true, report: { title: 'כותרת', headline: '', sections: [{ heading: 'בחנות', items: ['מכרנו', 'החזרנו'] }, { heading: 'תודות', items: ['לדפנה'] }], figures: [{ label: 'פריטים', value: '42' }] } })
  })

  it('names the problem in Hebrew', () => {
    expect(reportFromForm({ title: '', 's0.heading': 'a', 's0.items': 'b' })).toEqual({ ok: false, message: 'צריך כותרת.' })
    expect(reportFromForm({ title: 'x', 's0.heading': '', 's0.items': 'b' })).toMatchObject({ ok: false, message: expect.stringContaining('כותרת') })
    expect(reportFromForm({ title: 'x', 's0.heading': 'a', 's0.items': '' })).toMatchObject({ ok: false })
    expect(reportFromForm({ title: 'x', 'f0.label': 'a', 'f0.value': '' })).toMatchObject({ ok: false })
    expect(reportFromForm({ title: 'x' })).toEqual({ ok: false, message: 'הסיכום ריק. כתבו לפחות נושא אחד.' })
  })
})

describe('weekly summary: who sees and writes', () => {
  it('the whole team reads; only the owner writes', () => {
    for (const r of ROLES) expect(can(r, 'weekly:read'), r).toBe(true)
    for (const r of ROLES) expect(can(r, 'weekly:write'), r).toBe(r === 'owner')
  })

  it('a draft is visible only to a writer', () => {
    expect(visibleTo({ status: 'draft' }, false)).toBe(false)
    expect(visibleTo({ status: 'draft' }, true)).toBe(true)
    expect(visibleTo({ status: 'published' }, false)).toBe(true)
  })
})

describe('weekly summary: the store', () => {
  const store = () => memoryWeeklyStore(new Map<string, WeeklyRecord>())

  it('a new summary is a draft the team does not list', async () => {
    const s = store()
    await s.create({ weekStart: '2026-12-20', report, transcript: 'מכרנו 42 פריטים', createdBy: 'p1' })
    expect(await s.list({ includeDrafts: false })).toEqual([])
    expect(await s.list({ includeDrafts: true })).toHaveLength(1)
  })

  it('publishing is conditional on the loaded version, keeps its first time, and drafts back on request', async () => {
    const s = store()
    const a = await s.create({ weekStart: '2026-12-20', report, transcript: '', createdBy: 'p1' })
    const pub = await s.update(a.id, a.updatedAt, { status: 'published' })
    expect(pub.publishedAt).toBeTruthy()
    await expect(s.update(a.id, a.updatedAt, { report: { ...report, title: 'ישן' } })).rejects.toMatchObject({ message: expect.stringContaining('changed since') })
    const edited = await s.update(pub.id, pub.updatedAt, { report: { ...report, title: 'חדש' }, status: 'published' })
    expect(edited.publishedAt).toBe(pub.publishedAt)
    expect((await s.list({ includeDrafts: false }))[0]!.report.title).toBe('חדש')
    const back = await s.update(edited.id, edited.updatedAt, { status: 'draft' })
    expect(back.publishedAt).toBeNull()
    expect(await s.list({ includeDrafts: false })).toEqual([])
  })

  it('only a draft can be deleted', async () => {
    const s = store()
    const a = await s.create({ weekStart: '2026-12-20', report, transcript: '', createdBy: 'p1' })
    const pub = await s.update(a.id, a.updatedAt, { status: 'published' })
    await expect(s.removeDraft(pub.id, pub.updatedAt)).rejects.toThrow(/Only a draft/)
    const back = await s.update(pub.id, pub.updatedAt, { status: 'draft' })
    await s.removeDraft(back.id, back.updatedAt)
    expect(await s.get(a.id)).toBeNull()
  })

  it('lists newest week first', async () => {
    const s = store()
    for (const w of ['2026-12-06', '2026-12-20', '2026-12-13']) {
      const r = await s.create({ weekStart: w, report, transcript: '', createdBy: 'p1' })
      await s.update(r.id, r.updatedAt, { status: 'published' })
    }
    expect((await s.list({ includeDrafts: false })).map((r) => r.weekStart)).toEqual(['2026-12-20', '2026-12-13', '2026-12-06'])
  })
})

describe('weekly summary: drafting with Claude', () => {
  const answer = (text: string, stop = 'end_turn'): Create => async () => ({ stop_reason: stop, content: [{ type: 'text', text }], usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0 } }) as never

  it('the system prompt is frozen; the week and her words go in the user turn', async () => {
    let seen: Parameters<Create>[0] | null = null
    const create: Create = async (p) => {
      seen = p
      return answer(JSON.stringify(report))(p)
    }
    const out = await draftWeeklyReport('מכרנו 42 פריטים', '2026-12-20', { create, model: 'm' })
    expect(out).toMatchObject({ ok: true, report })
    const p = seen as unknown as { system: { text: string }[]; messages: { content: string }[]; tools?: unknown }
    expect(p.system[0]!.text).toBe(SYSTEM)
    expect(p.messages[0]!.content).toContain('מכרנו 42 פריטים')
    expect(p.messages[0]!.content).toContain('20/12 – 26/12/2026')
    expect(p.tools).toBeUndefined()
  })

  it('a refusal, a cut-off or a broken answer is said, never saved', async () => {
    expect(await draftWeeklyReport('x', '2026-12-20', { create: answer('', 'refusal'), model: 'm' })).toMatchObject({ ok: false })
    expect(await draftWeeklyReport('x', '2026-12-20', { create: answer('{"title"', 'max_tokens'), model: 'm' })).toMatchObject({ ok: false })
    expect(await draftWeeklyReport('x', '2026-12-20', { create: answer('not json'), model: 'm' })).toMatchObject({ ok: false })
    expect(await draftWeeklyReport('x', '2026-12-20', { create: answer(JSON.stringify({ title: 'x', headline: '', sections: [], figures: [] })), model: 'm' })).toMatchObject({ ok: false })
  })
})
