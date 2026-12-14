import 'server-only'
import { z } from 'zod'
import { env } from '@/lib/env'
import { fetchJson, SourceError } from '../http'

/**
 * The website manager's "שינוי באתר בשיחה" (/admin?tab=assistant), reached
 * from the portal with the website's COMMAND_CENTER_API_KEY (website PR #102).
 *
 * The website owns all of it: the catalog of editable texts, the prompt, the
 * checks every proposal passes (checkProposals + validateContent) and the
 * developer-request email. Nothing is re-implemented here. The website's
 * function only PROPOSES; a change reaches the site when the owner approves it
 * and the portal saves it through content-set (manage.ts), conditional on the
 * row the proposal was made from.
 */

/** Limits the website enforces (src/lib/contentAssistant/shared.ts LIMITS). Kept equal so the browser never sends what it refuses. */
export const SITE_CHAT_LIMITS = { turns: 30, textChars: 4000, imagesPerTurn: 4, imagesTotal: 4, imageChars: 900_000 } as const

export const siteChatTurn = z.object({
  role: z.enum(['owner', 'assistant']),
  text: z.string().max(SITE_CHAT_LIMITS.textChars * 3),
  images: z
    .array(z.string().max(SITE_CHAT_LIMITS.imageChars).regex(/^data:image\/(jpeg|png|webp);base64,/))
    .max(SITE_CHAT_LIMITS.imagesPerTurn)
    .optional(),
})
export type SiteChatTurn = z.infer<typeof siteChatTurn>

export const siteChange = z.object({
  key: z.string().regex(/^[a-z0-9_]{1,80}$/),
  label: z.string(),
  section: z.string(),
  summary: z.string(),
  before: z.string(),
  after: z.string(),
  show: z.object({ before: z.string(), after: z.string() }),
})
export type SiteChange = z.infer<typeof siteChange>

const siteChatResult = z.object({
  reply: z.string(),
  changes: z.array(siteChange),
  developerRequest: z.object({ subject: z.string(), details: z.string() }).nullable(),
  dropped: z.array(z.object({ key: z.string(), reason: z.string() })),
})
export type SiteChatResult = z.infer<typeof siteChatResult>

export type SiteChatOutcome = { ok: true; result: SiteChatResult } | { ok: false; status: number | null; message: string }

function connection() {
  const { url, commandKey } = env().website
  return url && commandKey ? { url, commandKey } : null
}

export const siteChatConfigured = () => connection() !== null

/** The website's own Hebrew refusal ("Claude עמוס כרגע…"), without the "HTTP 429: " the client adds. */
const hebrew = (e: SourceError) => e.message.replace(/^HTTP \d+: /, '')

const WEBSITE_TIMEOUT_MS = 58_000

/** One turn: the whole conversation goes to the website, its checked proposals come back. Never retried (a turn costs a Claude call). */
export async function askSiteChat(turns: SiteChatTurn[]): Promise<SiteChatOutcome> {
  const c = connection()
  if (!c) return { ok: false, status: null, message: 'החיבור לאתר לא מוגדר (WEBSITE_URL, WEBSITE_COMMAND_CENTER_KEY).' }
  try {
    const { data } = await fetchJson(`${c.url}/.netlify/functions/content-assistant`, {
      method: 'POST',
      idempotent: false,
      headers: { Authorization: `Bearer ${c.commandKey}` },
      body: { turns: turns.slice(-SITE_CHAT_LIMITS.turns) },
      timeoutMs: WEBSITE_TIMEOUT_MS,
    })
    const parsed = z.object({ result: siteChatResult }).safeParse(data)
    return parsed.success ? { ok: true, result: parsed.data.result } : { ok: false, status: 200, message: 'האתר ענה בצורה שלא הצלחנו לקרוא. ייתכן שהאתר לא מעודכן.' }
  } catch (e) {
    if (e instanceof SourceError) {
      if (e.status === 401 || e.status === 403) return { ok: false, status: e.status, message: 'האתר לא קיבל את המפתח של מערכת הניהול. צריך לעדכן את האתר (PR 102) או לבדוק את COMMAND_CENTER_API_KEY.' }
      if (e.status === 404) return { ok: false, status: 404, message: 'האתר לא עונה בכתובת הזאת. בדקו את WEBSITE_URL.' }
      if (e.status === null) return { ok: false, status: null, message: e.message.startsWith('timed out') ? 'Claude לא ענה בזמן. נסו לבקש שינוי קטן יותר.' : 'אין חיבור לאתר כרגע. נסו שוב.' }
      return { ok: false, status: e.status, message: hebrew(e) }
    }
    throw e
  }
}

export type DevRequest = { subject: string; description: string; sender: string; attachments: { name: string; content: string; type: string }[] }

/** A request the texts cannot express goes to the development team by the website's own email (send-change-request). */
export async function sendSiteDevRequest(r: DevRequest): Promise<{ ok: true; sent: boolean } | { ok: false; message: string }> {
  const c = connection()
  if (!c) return { ok: false, message: 'החיבור לאתר לא מוגדר.' }
  try {
    const { data } = await fetchJson<{ sent?: boolean; demo?: boolean; error?: string }>(`${c.url}/.netlify/functions/send-change-request`, {
      method: 'POST',
      idempotent: false,
      headers: { Authorization: `Bearer ${c.commandKey}` },
      body: { senderName: r.sender, subject: r.subject, description: r.description, priority: 'medium', section: 'אחר', attachments: r.attachments },
      timeoutMs: 30_000,
    })
    // The website answers 200 with sent:false when its email provider failed: that is a failure to say, not a success.
    if (data?.sent) return { ok: true, sent: true }
    if (data?.demo) return { ok: false, message: 'לאתר אין שירות מייל מוגדר, ולכן הבקשה לא נשלחה.' }
    return { ok: false, message: 'המייל לצוות הפיתוח לא נשלח. נסו שוב בעוד רגע.' }
  } catch (e) {
    if (e instanceof SourceError) return { ok: false, message: e.status === 401 || e.status === 403 ? 'האתר לא קיבל את המפתח של מערכת הניהול.' : 'אין חיבור לאתר כרגע. נסו שוב.' }
    throw e
  }
}
