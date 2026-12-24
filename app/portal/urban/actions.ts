'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { audit } from '@/lib/audit/audit'
import { getSession, requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { appendUrbanRow, refreshUrbanSheet } from '@/lib/integrations/urban/sheet'
import { failHe, type HeState } from '@/lib/portal/he-messages'
import { parsePlanDate, sheetDate, type NewProjectInput } from '@/lib/urban/model'

const text = (max = 200) => z.string().trim().max(max).optional().transform((v) => v || undefined)

const input = z.object({
  kind: z.enum(['project', 'developer']),
  developer: z.string().trim().min(1, 'developer').max(120),
  project: text(),
  city: text(80),
  apartmentsTotal: text(40),
  apartments: text(40),
  status: text(80),
  letterDate: text(40),
  evacuationDate: text(40),
  greenConsultant: text(120),
  standardsInstitute: text(120),
})

const SHEET_HE: [RegExp, string][] = [
  [/share the sheet|HTTP 403/i, 'לחשבון של המערכת אין הרשאת עריכה בגיליון. צריך לשתף את הגיליון עם החשבון (עורך) ולנסות שוב.'],
  [/not configured|GOOGLE_SERVICE_ACCOUNT_JSON/i, 'החיבור לגיליון עוד לא מוגדר, ולכן אי אפשר להוסיף מכאן. פנו למי שמתחזק את המערכות.'],
  [/^developer$/i, 'צריך לכתוב את שם היזם.'],
  [/letterDate/i, 'מועד מכתב הפינוי לא נקרא כתאריך. כתבו חודש ושנה (למשל 3-27) או תאריך מלא.'],
]

/**
 * Add a project, or a developer with no project yet, as ONE new row at the
 * end of the sheet's tab. The sheet stays the single place the data is typed:
 * the app never keeps a second copy. Audited before and after.
 */
export async function addUrbanRow(_p: HeState, form: FormData): Promise<HeState> {
  let user
  try {
    user = await requirePermission('urban:write')
  } catch {
    return { ok: false, message: 'אין לך הרשאה להוסיף פרויקטים.', at: Date.now() }
  }
  const s = (await getSession())!
  const parsed = input.safeParse(Object.fromEntries(form.entries()))
  if (!parsed.success) return { ok: false, message: failHe(parsed.error.issues[0]?.message, 'הפרטים לא תקינים.', SHEET_HE), at: Date.now() }
  const v = parsed.data
  for (const k of ['letterDate', 'evacuationDate'] as const) {
    if (v[k] && !parsePlanDate(sheetDate(v[k]!)) && !/^(לא ידוע|טרם נקבע)$/.test(v[k]!)) {
      return { ok: false, message: k === 'letterDate' ? 'מועד מכתב הפינוי לא נקרא כתאריך. בחרו חודש, או כתבו למשל 3-27.' : 'מועד פינוי הדירות לא נקרא כתאריך. בחרו חודש, או כתבו למשל 6-27.', at: Date.now() }
    }
  }
  const row: NewProjectInput = v.kind === 'developer'
    ? { developer: v.developer, city: v.city, status: v.status }
    : { developer: v.developer, project: v.project, city: v.city, apartmentsTotal: v.apartmentsTotal, apartments: v.apartments, status: v.status, letterDate: v.letterDate, evacuationDate: v.evacuationDate, greenConsultant: v.greenConsultant, standardsInstitute: v.standardsInstitute }
  // Internal columns (notes, responsibility, price per apartment) only from someone who may see them.
  if (can(s.user.role, 'urban:internal', s.overrides)) {
    const extra: Record<string, string> = {}
    for (const [k, val] of form.entries()) if (k.startsWith('extra.') && typeof val === 'string' && val.trim()) extra[k.slice(6)] = val.trim().slice(0, 2000)
    row.extra = extra
  }
  const target = `${row.developer}${row.project ? ` · ${row.project}` : ''}`
  const detail = { kind: v.kind, developer: row.developer, project: row.project ?? null, city: row.city ?? null, internalColumns: Object.keys(row.extra ?? {}) }
  await audit(user, { action: 'urban.add_row', product: 'urban', target, outcome: 'requested', detail })
  try {
    const r = await appendUrbanRow(row)
    await audit(user, { action: 'urban.add_row', product: 'urban', target, outcome: 'succeeded', detail: { ...detail, sheetRow: r.row } })
    revalidatePath('/portal/urban')
    return { ok: true, at: Date.now(), message: v.kind === 'developer' ? `היזם נוסף לגיליון${r.row ? ` (שורה ${r.row})` : ''}.` : `הפרויקט נוסף לגיליון${r.row ? ` (שורה ${r.row})` : ''}.` }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    await audit(user, { action: 'urban.add_row', product: 'urban', target, outcome: 'failed', detail: { ...detail, error: message } })
    return { ok: false, at: Date.now(), message: failHe(message, 'לא נוסף לגיליון.', SHEET_HE) }
  }
}

/** "רענון מהגיליון": drop the two-minute cache and read the sheet now. */
export async function refreshUrban(): Promise<void> {
  await requirePermission('urban:read')
  await refreshUrbanSheet()
  revalidatePath('/portal/urban')
}
