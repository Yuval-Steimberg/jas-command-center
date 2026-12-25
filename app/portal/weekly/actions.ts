'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { anthropicClient, aiErrorCode, apiErrorDetail, resilientCreate } from '@/lib/anthropic'
import { requirePermission, type CurrentUser } from '@/lib/auth/session'
import { allowAttempt } from '@/lib/auth/rate-limit'
import { audit } from '@/lib/audit/audit'
import { env } from '@/lib/env'
import { OpsSetupError } from '@/lib/ops/store'
import { failHe, type HeState } from '@/lib/portal/he-messages'
import { draftWeeklyReport } from '@/lib/weekly/generate'
import { getWeeklyStore } from '@/lib/weekly/store'
import { isWeekStart, LIMITS, reportFromForm, ungroundedFigures, type WeeklyRecord } from '@/lib/weekly/model'

/**
 * The weekly summary's writes, each behind weekly:write (checked here, never
 * by hiding a button) and audited `requested` before and the outcome after
 * (product `portal`). Drafting asks Claude and saves a DRAFT only: nothing
 * reaches the team until the owner presses "פרסום לצוות".
 */

const now = () => Date.now()
const SETUP_HE: [RegExp, string][] = [[/do not exist yet|0023/i, 'טבלת הסיכומים עוד לא קיימת. צריך להריץ את 0023_weekly_reports.sql ב-Supabase.']]
const AI_ERROR: Record<ReturnType<typeof aiErrorCode>, string> = {
  workspace: 'החיבור ל-Claude דורש הגדרת ANTHROPIC_WORKSPACE_ID.',
  key: 'מפתח ה-API של Claude לא תקין.',
  rate: 'Claude עמוס כרגע. נסו שוב בעוד רגע.',
  timeout: 'Claude לא ענה בזמן. נסו שוב, או הקלטה קצרה יותר.',
  unreachable: 'אין חיבור ל-Claude כרגע. נסו שוב.',
  service: 'שגיאה בחיבור ל-Claude. נסו שוב.',
}

async function writer(): Promise<CurrentUser | null> {
  try {
    return await requirePermission('weekly:write')
  } catch {
    return null
  }
}

const str = (form: FormData, k: string) => {
  const v = form.get(k)
  return typeof v === 'string' ? v : ''
}

const revalidate = (id?: string) => {
  revalidatePath('/portal')
  revalidatePath('/portal/weekly')
  if (id) revalidatePath(`/portal/weekly/${id}`)
}

/** "הכנת הסיכום": her words → Claude → a saved draft, then straight to the edit screen. */
export async function draftWeeklyAct(_p: HeState, form: FormData): Promise<HeState> {
  const user = await writer()
  if (!user) return { ok: false, message: 'רק מי שמפרסם את הסיכום השבועי יכול להכין אותו.', at: now() }
  const weekStart = str(form, 'weekStart')
  const transcript = str(form, 'transcript').replace(/[ \t]+/g, ' ').trim()
  if (!isWeekStart(weekStart)) return { ok: false, message: 'בחרו את השבוע.', at: now() }
  if (transcript.length < 20) return { ok: false, message: 'ספרו קצת יותר על השבוע (הקליטו או כתבו), ואז נסו שוב.', at: now() }
  if (transcript.length > LIMITS.transcript) return { ok: false, message: 'ההקלטה ארוכה מדי. קצרו קצת ונסו שוב.', at: now() }
  const { apiKey, workspaceId, model } = env().assistant
  if (!apiKey) return { ok: false, message: 'החיבור ל-Claude עוד לא הוגדר (ANTHROPIC_API_KEY).', at: now() }
  if (!allowAttempt(`weekly-draft:${user.id}`, Date.now(), 10, 10 * 60_000)) return { ok: false, message: 'יותר מדי ניסיונות בזמן קצר. נסו שוב בעוד כמה דקות.', at: now() }

  const detail = { weekStart, words: transcript.split(/\s+/).length }
  await audit(user, { action: 'weekly.draft', product: 'portal', target: weekStart, outcome: 'requested', via: 'assistant', detail })
  let id: string
  try {
    const out = await draftWeeklyReport(transcript, weekStart, { create: resilientCreate(anthropicClient({ apiKey, workspaceId, timeout: 50_000 })), model })
    if (!out.ok) {
      await audit(user, { action: 'weekly.draft', product: 'portal', target: weekStart, outcome: 'failed', via: 'assistant', detail: { ...detail, error: out.message } })
      return { ok: false, message: out.message, at: now() }
    }
    const rec = await getWeeklyStore().create({ weekStart, report: out.report, transcript, createdBy: user.id })
    id = rec.id
    await audit(user, {
      action: 'weekly.draft',
      product: 'portal',
      target: rec.id,
      outcome: 'succeeded',
      via: 'assistant',
      detail: { ...detail, title: out.report.title, sections: out.report.sections.length, figures: out.report.figures.length, usage: out.usage },
    })
  } catch (e) {
    const setup = e instanceof OpsSetupError
    await audit(user, { action: 'weekly.draft', product: 'portal', target: weekStart, outcome: 'failed', via: 'assistant', detail: { ...detail, error: setup ? 'needs_migration' : aiErrorCode(e), api: apiErrorDetail(e) } }).catch(() => {})
    return { ok: false, message: setup ? SETUP_HE[0]![1] : apiErrorDetail(e) !== null ? AI_ERROR[aiErrorCode(e)] : failHe(e instanceof Error ? e.message : String(e), 'לא נשמר.'), at: now() }
  }
  revalidate()
  redirect(`/portal/weekly/${id}/edit?new=1`)
}

/**
 * "שמירה" / "שמירה ופרסום" on the edit screen. The form is re-validated here
 * (it came from the browser), saved conditional on the version it was loaded
 * with, and published only when every figure's number was said, or the owner
 * ticked that she checked them.
 */
export async function saveWeeklyAct(_p: HeState, form: FormData): Promise<HeState> {
  const user = await writer()
  if (!user) return { ok: false, message: 'אין לך הרשאה לערוך את הסיכום השבועי.', at: now() }
  const id = str(form, 'id')
  const expected = str(form, 'updatedAt')
  const weekStart = str(form, 'weekStart')
  const asked = str(form, 'intent') === 'publish'
  if (!isWeekStart(weekStart)) return { ok: false, message: 'בחרו את השבוע.', at: now() }
  const fields: Record<string, string> = {}
  for (const [k, v] of form.entries()) if (typeof v === 'string') fields[k] = v
  const parsed = reportFromForm(fields)
  if (!parsed.ok) return { ok: false, message: parsed.message, at: now() }

  const store = getWeeklyStore()
  let before: WeeklyRecord | null
  try {
    before = await store.get(id)
  } catch (e) {
    return { ok: false, message: failHe(e instanceof Error ? e.message : String(e), 'לא נשמר.', SETUP_HE), at: now() }
  }
  if (!before) return { ok: false, message: 'הסיכום הזה כבר לא קיים.', at: now() }
  // A published summary has no private draft: saving it changes what the team reads, so it passes the publish checks too.
  const publish = asked || before.status === 'published'
  const unchecked = ungroundedFigures(parsed.report, before.transcript)
  if (publish && unchecked.length && str(form, 'figuresChecked') !== 'on') {
    const names = unchecked.map((i) => `"${parsed.report.figures[i]!.label}"`).join(', ')
    return { ok: false, message: `לא נמצא בהקלטה המספר של ${names}. תקנו או מחקו אותו, או סמנו שבדקתם, ואז פרסמו.`, at: now() }
  }

  const action = publish ? 'weekly.publish' : 'weekly.edit'
  const target = id
  await audit(user, { action, product: 'portal', target, outcome: 'requested', detail: { weekStart, title: parsed.report.title } })
  try {
    const after = await store.update(id, expected, { weekStart, report: parsed.report, ...(publish ? { status: 'published' as const } : {}) })
    await audit(user, {
      action,
      product: 'portal',
      target,
      outcome: 'succeeded',
      detail: { before: { weekStart: before.weekStart, status: before.status, report: before.report }, after: { weekStart: after.weekStart, status: after.status, report: after.report }, figuresUnchecked: unchecked.length },
    })
    revalidate(id)
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    await audit(user, { action, product: 'portal', target, outcome: 'failed', detail: { error: message } })
    return { ok: false, message: failHe(message, 'לא נשמר.', SETUP_HE), at: now() }
  }
  if (asked) redirect(`/portal/weekly/${id}?published=1`)
  return { ok: true, message: before.status === 'published' ? 'נשמר. הצוות רואה את הגרסה המעודכנת.' : 'הטיוטה נשמרה. הצוות עוד לא רואה אותה.', at: now() }
}

/** "החזרה לטיוטה" (the team stops seeing it) and "מחיקת הטיוטה". */
export async function weeklyStatusAct(_p: HeState, form: FormData): Promise<HeState> {
  const user = await writer()
  if (!user) return { ok: false, message: 'אין לך הרשאה לשנות את הסיכום השבועי.', at: now() }
  const id = str(form, 'id')
  const expected = str(form, 'updatedAt')
  const op = str(form, 'op')
  if (op !== 'unpublish' && op !== 'delete') return { ok: false, message: 'פעולה לא מוכרת.', at: now() }
  const action = op === 'delete' ? 'weekly.delete' : 'weekly.unpublish'
  await audit(user, { action, product: 'portal', target: id, outcome: 'requested', detail: {} })
  const store = getWeeklyStore()
  try {
    const before = await store.get(id)
    if (op === 'delete') await store.removeDraft(id, expected)
    else await store.update(id, expected, { status: 'draft' })
    await audit(user, { action, product: 'portal', target: id, outcome: 'succeeded', detail: { before: before ? { weekStart: before.weekStart, status: before.status, title: before.report.title } : null } })
    revalidate(id)
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    await audit(user, { action, product: 'portal', target: id, outcome: 'failed', detail: { error: message } })
    const extra: [RegExp, string][] = [...SETUP_HE, [/Only a draft/i, 'אפשר למחוק רק טיוטה. החזירו אותו לטיוטה קודם.']]
    return { ok: false, message: failHe(message, 'לא בוצע.', extra), at: now() }
  }
  if (op === 'delete') redirect('/portal/weekly')
  return { ok: true, message: 'הוחזר לטיוטה. הצוות כבר לא רואה אותו.', at: now() }
}
