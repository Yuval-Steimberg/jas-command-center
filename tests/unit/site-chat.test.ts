import { afterEach, describe, expect, it, vi } from 'vitest'
import { usesSiteChat } from '@/lib/portal/site-chat-access'

const KEY = 'k'.repeat(40)
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const change = { key: 'home_hero_subtitle', label: 'כותרת משנה', section: 'home', summary: 's', before: 'ישן', after: 'חדש', show: { before: 'ישן', after: 'חדש' } }

describe('who uses the site chat', () => {
  it('is the owner role only', () => {
    expect(usesSiteChat('owner')).toBe(true)
    for (const r of ['admin', 'operations_manager', 'seller', 'scheduler', null, undefined, '']) expect(usesSiteChat(r)).toBe(false)
  })
})

describe('the website assistant through the command center key', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  const setup = (res: () => Response) => {
    vi.stubEnv('WEBSITE_URL', 'https://site.example')
    vi.stubEnv('WEBSITE_COMMAND_CENTER_KEY', KEY)
    const fetch = vi.fn(async () => res())
    vi.stubGlobal('fetch', fetch)
    return fetch
  }

  it('says it is not connected, and sends nothing', async () => {
    vi.stubEnv('WEBSITE_URL', '')
    vi.stubEnv('WEBSITE_COMMAND_CENTER_KEY', '')
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const { askSiteChat, siteChatConfigured } = await import('@/lib/integrations/website/site-chat')
    expect(siteChatConfigured()).toBe(false)
    expect(await askSiteChat([{ role: 'owner', text: 'x' }])).toMatchObject({ ok: false })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('sends the conversation with the key, once, and returns the website\'s checked proposals', async () => {
    const fetch = setup(() => reply(200, { result: { reply: 'הבנתי', changes: [change], developerRequest: null, dropped: [] } }))
    const { askSiteChat } = await import('@/lib/integrations/website/site-chat')
    const r = await askSiteChat([{ role: 'owner', text: 'לשנות כותרת' }])
    expect(r).toMatchObject({ ok: true, result: { reply: 'הבנתי', changes: [{ key: 'home_hero_subtitle', after: 'חדש' }] } })
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://site.example/.netlify/functions/content-assistant')
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`)
    expect(JSON.parse(String(init.body)).turns).toEqual([{ role: 'owner', text: 'לשנות כותרת' }])
  })

  it('passes the website\'s own Hebrew refusal through, and never retries a turn', async () => {
    const fetch = setup(() => reply(429, { error: 'Claude עמוס כרגע — נסו שוב בעוד רגע' }))
    const { askSiteChat } = await import('@/lib/integrations/website/site-chat')
    expect(await askSiteChat([{ role: 'owner', text: 'x' }])).toEqual({ ok: false, status: 429, message: 'Claude עמוס כרגע — נסו שוב בעוד רגע' })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('names the key when the website refuses it (an older website)', async () => {
    setup(() => reply(401, { error: 'Not signed in' }))
    const { askSiteChat } = await import('@/lib/integrations/website/site-chat')
    const r = await askSiteChat([{ role: 'owner', text: 'x' }])
    expect(r.ok).toBe(false)
    expect(!r.ok && r.message).toContain('COMMAND_CENTER_API_KEY')
  })

  it('does not trust a reply that is not the expected shape', async () => {
    setup(() => reply(200, { result: { reply: 'x', changes: [{ key: 'BAD KEY' }] } }))
    const { askSiteChat } = await import('@/lib/integrations/website/site-chat')
    expect((await askSiteChat([{ role: 'owner', text: 'x' }])).ok).toBe(false)
  })

  it('reports a developer request the website did not email as not sent', async () => {
    setup(() => reply(200, { sent: false, error: 'SendGrid 401' }))
    const { sendSiteDevRequest } = await import('@/lib/integrations/website/site-chat')
    expect(await sendSiteDevRequest({ subject: 's', description: 'd', sender: 'x', attachments: [] })).toMatchObject({ ok: false })
  })

  it('sends a developer request with the key and says so when it went out', async () => {
    const fetch = setup(() => reply(200, { sent: true }))
    const { sendSiteDevRequest } = await import('@/lib/integrations/website/site-chat')
    expect(await sendSiteDevRequest({ subject: 's', description: 'd', sender: 'x', attachments: [] })).toEqual({ ok: true, sent: true })
    expect((fetch.mock.calls[0] as unknown as [string])[0]).toBe('https://site.example/.netlify/functions/send-change-request')
  })
})
