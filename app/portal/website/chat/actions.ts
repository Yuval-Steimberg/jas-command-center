'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { requirePermission, type CurrentUser } from '@/lib/auth/session'
import { allowAttempt } from '@/lib/auth/rate-limit'
import { audit } from '@/lib/audit/audit'
import { invalidate } from '@/lib/integrations/cache'
import { listWebsiteContent, setWebsiteContent } from '@/lib/integrations/website/manage'
import { askSiteChat, sendSiteDevRequest, siteChange, siteChatTurn, SITE_CHAT_LIMITS, type SiteChatResult } from '@/lib/integrations/website/site-chat'
import { usesSiteChat } from '@/lib/portal/site-chat-access'

/**
 * "שינוי באתר בשיחה" in the portal. Three server actions, owner only (checked
 * here, never by hiding the page):
 * - askSiteChatAct: one turn on the website's own assistant, which only
 *   proposes. Each proposal is stamped with the row it was made from
 *   (updated_at, read straight after), so publishing it later is refused if
 *   anyone saved that text in between.
 * - publishSiteChangeAct: the owner approved ONE card. It came back from the
 *   browser, so it is re-validated, and saved through content-set (the website
 *   validates the value again and refuses a stale row with 409).
 * - sendSiteDevRequestAct: what texts cannot do goes to development by the
 *   website's own change-request email.
 * Every one is audited, via = assistant, before and after.
 */

const LIMIT = 20
const WINDOW_MS = 10 * 60_000
const clip = (v: string) => (v.length > 600 ? `${v.slice(0, 600)}…` : v)

async function owner(): Promise<CurrentUser | null> {
  try {
    const user = await requirePermission('website:write')
    return usesSiteChat(user.role) ? user : null
  } catch {
    return null
  }
}

/** A proposal as the page holds it: the website's change plus the row version it was checked against. */
export type SiteCard = SiteChatResult['changes'][number] & { expectUpdatedAt: string | null; publishable: boolean }
export type SiteAskOutcome = { ok: true; reply: string; cards: SiteCard[]; dropped: SiteChatResult['dropped']; developerRequest: SiteChatResult['developerRequest']; problem: string | null } | { ok: false; message: string }

export async function askSiteChatAct(raw: unknown): Promise<SiteAskOutcome> {
  const user = await owner()
  if (!user) return { ok: false, message: 'שינוי האתר בשיחה פתוח לבעלי העסק בלבד.' }
  const parsed = z.array(siteChatTurn).min(1).max(SITE_CHAT_LIMITS.turns * 2).safeParse(raw)
  if (!parsed.success) return { ok: false, message: 'מה לשנות? כתבו, הקליטו או צרפו צילום מסך.' }
  const turns = parsed.data.slice(-SITE_CHAT_LIMITS.turns)
  if (turns[turns.length - 1]!.role !== 'owner') return { ok: false, message: 'מה לשנות? כתבו, הקליטו או צרפו צילום מסך.' }
  if (!allowAttempt(`site-chat:${user.id}`, Date.now(), LIMIT, WINDOW_MS)) return { ok: false, message: 'יותר מדי בקשות בזמן קצר. נסו שוב בעוד כמה דקות.' }

  const question = turns[turns.length - 1]!.text.slice(0, 500)
  const out = await askSiteChat(turns)
  if (!out.ok) {
    await audit(user, { action: 'website.chat.ask', product: 'website', target: null, outcome: 'failed', via: 'assistant', detail: { question, status: out.status, error: out.message } })
    return { ok: false, message: out.message }
  }
  const r = out.result

  // The version of every proposed text, read now (not from the 30 s list cache).
  let cards: SiteCard[] = r.changes.map((c) => ({ ...c, expectUpdatedAt: null, publishable: false }))
  let problem: string | null = null
  if (r.changes.length) {
    invalidate('website:content')
    const content = await listWebsiteContent()
    if (content.state !== 'ok') problem = 'לא הצלחנו לקרוא את טקסטי האתר כרגע, ולכן אי אפשר לפרסם. נסו לשלוח שוב בעוד רגע.'
    else {
      const rows = new Map(content.data.items.map((i) => [i.key, i]))
      cards = r.changes.map((c) => {
        const row = rows.get(c.key)
        return { ...c, expectUpdatedAt: row?.updated_at ?? null, publishable: !!row }
      })
    }
  }
  await audit(user, {
    action: 'website.chat.ask',
    product: 'website',
    target: null,
    outcome: 'succeeded',
    via: 'assistant',
    detail: { question, proposed: r.changes.map((c) => `${c.key}: ${c.summary}`), dropped: r.dropped, developerRequest: r.developerRequest?.subject ?? null },
  })
  return { ok: true, reply: r.reply, cards, dropped: r.dropped, developerRequest: r.developerRequest, problem }
}

const publishInput = siteChange.extend({ expectUpdatedAt: z.string().nullable() })

export async function publishSiteChangeAct(raw: unknown): Promise<{ ok: boolean; stale?: boolean; message: string }> {
  const user = await owner()
  if (!user) return { ok: false, message: 'שינוי האתר בשיחה פתוח לבעלי העסק בלבד.' }
  const parsed = publishInput.safeParse(raw)
  if (!parsed.success) return { ok: false, message: 'השינוי הזה כבר לא תקף. בקשו אותו שוב.' }
  const c = parsed.data
  const target = `content:${c.key}`
  const detail = { summary: c.summary, before: clip(c.before), after: clip(c.after) }
  await audit(user, { action: 'website.content.set', product: 'website', target, outcome: 'requested', via: 'assistant', detail })
  let out: { ok: boolean; stale?: boolean; message: string }
  try {
    const res = await setWebsiteContent(c.key, c.after, c.expectUpdatedAt)
    out = res.ok
      ? { ok: true, message: 'פורסם באתר' }
      : res.conflict
        ? { ok: false, stale: true, message: 'מישהו שינה את הטקסט הזה בינתיים. בקשו מ-Claude להכין את השינוי שוב.' }
        : { ok: false, message: `האתר לא קיבל את השינוי: ${res.message}` }
  } catch (e) {
    out = { ok: false, message: `לא פורסם: ${e instanceof Error ? e.message : String(e)}` }
  }
  await audit(user, { action: 'website.content.set', product: 'website', target, outcome: out.ok ? 'succeeded' : 'failed', via: 'assistant', detail: out.ok ? detail : { ...detail, message: out.message } })
  if (out.ok) revalidatePath('/website/content')
  return out
}

const devInput = z.object({
  subject: z.string().trim().min(2).max(200),
  details: z.string().trim().min(2).max(8000),
  conversation: z.array(z.object({ role: z.enum(['owner', 'assistant']), text: z.string().max(12_000) })).max(60),
  screenshots: z.array(z.string().max(SITE_CHAT_LIMITS.imageChars).regex(/^data:image\/jpeg;base64,/)).max(SITE_CHAT_LIMITS.imagesTotal),
})

export async function sendSiteDevRequestAct(raw: unknown): Promise<{ ok: boolean; message: string }> {
  const user = await owner()
  if (!user) return { ok: false, message: 'שינוי האתר בשיחה פתוח לבעלי העסק בלבד.' }
  const parsed = devInput.safeParse(raw)
  if (!parsed.success) return { ok: false, message: 'הבקשה חסרה נושא או פירוט.' }
  const r = parsed.data
  const who = user.name || user.email
  // The whole conversation, so the developer reads what was asked in the owner's words, as the website's own screen sends it.
  const transcript = r.conversation.map((m) => `${m.role === 'owner' ? who : 'Claude'}: ${m.text}`).join('\n\n')
  await audit(user, { action: 'website.dev_request', product: 'website', target: null, outcome: 'requested', via: 'assistant', detail: { subject: r.subject, details: clip(r.details) } })
  const res = await sendSiteDevRequest({
    sender: `פורטל הצוות · שיחה עם Claude · ${who}`,
    subject: r.subject,
    description: `${r.details}\n\n── השיחה ──\n${transcript}`,
    attachments: r.screenshots.map((s, i) => ({ name: `screenshot-${i + 1}.jpg`, content: s.split(',')[1] ?? '', type: 'image/jpeg' })),
  })
  await audit(user, { action: 'website.dev_request', product: 'website', target: null, outcome: res.ok ? 'succeeded' : 'failed', via: 'assistant', detail: res.ok ? { subject: r.subject } : { subject: r.subject, message: res.message } })
  return res.ok ? { ok: true, message: 'נשלח לצוות הפיתוח במייל.' } : { ok: false, message: res.message }
}
