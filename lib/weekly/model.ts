import { z } from 'zod'

/**
 * The weekly summary ("הסיכום השבועי", owner's request 2026-12-25). The owner
 * records (or types) what happened this week; Claude turns her words into a
 * report in this fixed shape; she reads it, fixes it and publishes it; the
 * team opens it from the portal. Pure: no I/O, shared by the pages, the
 * actions and the tests.
 *
 * The page draws the report (logo, colours, layout); the model only fills
 * these fields, so it can never change the look, and it never writes HTML.
 */

// Room for a full written report (the owner's own, 25.12.2026: 9 chapters, 17 topics); Claude is still asked for 2-6 topics.
export const LIMITS = { title: 80, headline: 400, heading: 80, item: 700, items: 20, sections: 20, figures: 8, label: 60, value: 40, transcript: 30_000 } as const

const line = (max: number) => z.string().trim().min(1).max(max)

export const SectionSchema = z.object({
  heading: line(LIMITS.heading),
  items: z.array(line(LIMITS.item)).min(1).max(LIMITS.items),
})

export const FigureSchema = z.object({ label: line(LIMITS.label), value: line(LIMITS.value) })

export const ReportSchema = z.object({
  title: line(LIMITS.title),
  headline: z.string().trim().max(LIMITS.headline),
  sections: z.array(SectionSchema).max(LIMITS.sections),
  figures: z.array(FigureSchema).max(LIMITS.figures),
})
export type WeeklyReport = z.infer<typeof ReportSchema>

export type WeeklyStatus = 'draft' | 'published'

export interface WeeklyRecord {
  id: string
  /** The Sunday that opens the week (YYYY-MM-DD, Israel's Sunday–Saturday week). */
  weekStart: string
  status: WeeklyStatus
  report: WeeklyReport
  /** What the owner said, as recognised. Kept for her own review; never shown to the team. */
  transcript: string
  createdBy: string
  createdAt: string
  updatedAt: string
  publishedAt: string | null
}

/** The strict JSON schema the model answers in (structured output). Same shape as ReportSchema. */
export function reportJsonSchema() {
  const str = { type: 'string' } as const
  return {
    type: 'object',
    additionalProperties: false,
    required: ['title', 'headline', 'sections', 'figures'],
    properties: {
      title: str,
      headline: str,
      sections: {
        type: 'array',
        items: { type: 'object', additionalProperties: false, required: ['heading', 'items'], properties: { heading: str, items: { type: 'array', items: str } } },
      },
      figures: {
        type: 'array',
        items: { type: 'object', additionalProperties: false, required: ['label', 'value'], properties: { label: str, value: str } },
      },
    },
  } as const
}

/**
 * The model's answer, trimmed to the limits instead of refused: a section with
 * one bullet too many is still a usable draft, and the owner edits it anyway.
 * Returns null only when there is nothing to show.
 */
export function clampReport(raw: unknown): WeeklyReport | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const s = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
  const sections = (Array.isArray(r.sections) ? r.sections : [])
    .map((x) => {
      const o = (x ?? {}) as Record<string, unknown>
      const items = (Array.isArray(o.items) ? o.items : []).map((i) => s(i, LIMITS.item)).filter(Boolean).slice(0, LIMITS.items)
      return { heading: s(o.heading, LIMITS.heading), items }
    })
    .filter((x) => x.heading && x.items.length)
    .slice(0, LIMITS.sections)
  const figures = (Array.isArray(r.figures) ? r.figures : [])
    .map((x) => {
      const o = (x ?? {}) as Record<string, unknown>
      return { label: s(o.label, LIMITS.label), value: s(o.value, LIMITS.value) }
    })
    .filter((x) => x.label && x.value)
    .slice(0, LIMITS.figures)
  const title = s(r.title, LIMITS.title)
  if (!title || (!sections.length && !figures.length)) return null
  return { title, headline: s(r.headline, LIMITS.headline), sections, figures }
}

/**
 * Figures whose number the owner never said. A summary is only worth reading
 * if its numbers are hers: any digit run in a figure that does not appear in
 * the transcript is flagged on the edit screen, and publishing asks her to
 * fix or remove it. "1,200" and "1200" count as the same number.
 */
export function ungroundedFigures(report: WeeklyReport, transcript: string): number[] {
  const said = new Set(numbersIn(transcript))
  const out: number[] = []
  report.figures.forEach((f, i) => {
    const nums = numbersIn(f.value)
    if (nums.some((n) => !said.has(n))) out.push(i)
  })
  return out
}

const HE_NUMBERS: Record<string, string> = {
  אחד: '1', אחת: '1', שניים: '2', שתיים: '2', שלושה: '3', שלוש: '3', ארבעה: '4', ארבע: '4', חמישה: '5', חמש: '5',
  שישה: '6', שש: '6', שבעה: '7', שבע: '7', שמונה: '8', תשעה: '9', תשע: '9', עשרה: '10', עשר: '10',
}

/** Digit runs (thousands separators dropped), plus Hebrew number words one to ten, since speech recognition writes those as words. */
export function numbersIn(text: string): string[] {
  const out = (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, '').replace(/\.0+$/, ''))
  for (const w of text.split(/[^\u0590-\u05FF]+/)) {
    const bare = w.replace(/^[והבלמש]/, '')
    const n = HE_NUMBERS[w] ?? HE_NUMBERS[bare]
    if (n) out.push(n)
  }
  return out
}

/** The Sunday (Israel time) of the week `at` falls in, as YYYY-MM-DD. */
export function weekOf(at: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' }).formatToParts(at)
  const get = (t: string) => parts.find((p) => p.type === t)!.value
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'))
  const d = new Date(Date.UTC(Number(get('year')), Number(get('month')) - 1, Number(get('day'))))
  d.setUTCDate(d.getUTCDate() - days)
  return d.toISOString().slice(0, 10)
}

export const isWeekStart = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).getUTCDay() === 0

/** "21/12 – 27/12/2026": the week's Sunday to Saturday. */
export function weekLabel(weekStart: string): string {
  const a = new Date(`${weekStart}T00:00:00Z`)
  const b = new Date(a)
  b.setUTCDate(b.getUTCDate() + 6)
  const dm = (d: Date) => `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`
  return `${dm(a)} – ${dm(b)}/${b.getUTCFullYear()}`
}

/** The last few Sundays, newest first, for the week picker. */
export function recentWeeks(now: Date, n = 4): string[] {
  const first = new Date(`${weekOf(now)}T00:00:00Z`)
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(first)
    d.setUTCDate(d.getUTCDate() - 7 * i)
    return d.toISOString().slice(0, 10)
  })
}

/**
 * The edit form back into a report. Sections are numbered fields
 * (`s0.heading`, `s0.items` with one bullet per line); a section left empty is
 * dropped, so emptying it is how it is removed. Figures are `f0.label` /
 * `f0.value`. Returns the first problem in Hebrew instead of throwing.
 */
export function reportFromForm(form: Record<string, string>): { ok: true; report: WeeklyReport } | { ok: false; message: string } {
  const get = (k: string) => (form[k] ?? '').trim()
  const sections: WeeklyReport['sections'] = []
  for (let i = 0; i < 20; i++) {
    const heading = get(`s${i}.heading`)
    const items = get(`s${i}.items`)
      .split(/\r?\n/)
      .map((l) => l.replace(/^[\s\-–•*·]+/, '').trim())
      .filter(Boolean)
    if (!heading && !items.length) continue
    if (!heading) return { ok: false, message: 'לאחד הנושאים חסרה כותרת.' }
    if (!items.length) return { ok: false, message: `בנושא "${heading}" אין אף שורה. כתבו שורה או מחקו גם את הכותרת.` }
    sections.push({ heading, items })
  }
  const figures: WeeklyReport['figures'] = []
  for (let i = 0; i < 20; i++) {
    const label = get(`f${i}.label`)
    const value = get(`f${i}.value`)
    if (!label && !value) continue
    if (!label || !value) return { ok: false, message: 'למספר אחד חסר שם או ערך.' }
    figures.push({ label, value })
  }
  const parsed = ReportSchema.safeParse({ title: get('title'), headline: get('headline'), sections, figures })
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const where = issue?.path[0]
    const msg =
      where === 'title'
        ? issue?.code === 'too_small' ? 'צריך כותרת.' : `הכותרת ארוכה מדי (עד ${LIMITS.title} תווים).`
        : where === 'headline'
          ? `פסקת הפתיחה ארוכה מדי (עד ${LIMITS.headline} תווים).`
          : where === 'sections'
            ? `יותר מדי נושאים או שורות ארוכות מדי (עד ${LIMITS.sections} נושאים, ${LIMITS.items} שורות בכל אחד, ${LIMITS.item} תווים בשורה).`
            : `יותר מדי מספרים או שמות ארוכים מדי (עד ${LIMITS.figures}).`
    return { ok: false, message: msg }
  }
  if (!parsed.data.sections.length && !parsed.data.figures.length) return { ok: false, message: 'הסיכום ריק. כתבו לפחות נושא אחד.' }
  return { ok: true, report: parsed.data }
}

/** Who sees what: the team sees published reports only; a writer also sees drafts. */
export function visibleTo(r: Pick<WeeklyRecord, 'status'>, canWrite: boolean): boolean {
  return r.status === 'published' || canWrite
}

/** One person's opens of one summary (migration 0024). */
export interface WeeklyOpen {
  profileId: string
  firstOpenedAt: string
  lastOpenedAt: string
  opens: number
}

export interface Reader {
  id: string
  name: string
}

/**
 * Who opened a summary and who has not yet, for the owner. `team` = the
 * people expected to read it (active staff who do not write summaries);
 * anyone who opened it is listed even if no longer on the team. Names only
 * come from the staff list; an id the list does not know is "איש צוות".
 */
export function readersOf(opens: WeeklyOpen[], staff: Reader[] | null, team: Reader[] | null) {
  const names = new Map((staff ?? []).map((p) => [p.id, p.name]))
  const opened = [...opens]
    .sort((a, b) => a.firstOpenedAt.localeCompare(b.firstOpenedAt))
    .map((o) => ({ ...o, name: names.get(o.profileId) || 'איש צוות' }))
  const seen = new Set(opens.map((o) => o.profileId))
  const notOpened = team ? team.filter((p) => !seen.has(p.id)).map((p) => p.name).sort((a, b) => a.localeCompare(b, 'he')) : null
  return { opened, notOpened, teamSize: team ? team.length : null }
}
