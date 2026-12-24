import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { generateKeyPairSync } from 'node:crypto'
import { resetSourceCache } from './fake-server'
import { appendUrbanRow, getUrbanSheet, tabRange } from '@/lib/integrations/urban/sheet'

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const keyFile = { type: 'service_account', client_email: 'cc-sheets@jas.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() }
const HEADER = ['שם היזם', 'עיר', 'כתובת', 'מספר דירות', 'יבפועל - לפי החוזה ', 'עלות לדירה', 'סה"כ הכנסות', 'סטטוס', 'אחריות', 'מועד מכתב פינוי', 'מועד פינוי בפועל ', 'מועד תשלום משועק', 'הערות ', 'יועץ בניה ירןוקה', 'מכון התעדה']

beforeEach(() => {
  resetSourceCache()
  delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON
  delete process.env.GA4_SERVICE_ACCOUNT_JSON
  delete process.env.URBAN_SHEET_ID
  delete process.env.URBAN_SHEET_TAB
})
afterEach(() => vi.unstubAllGlobals())

describe('urban renewal sheet', () => {
  it('is not configured, never empty, without a service account', async () => {
    expect(await getUrbanSheet()).toMatchObject({ state: 'not_configured', missing: ['GOOGLE_SERVICE_ACCOUNT_JSON'] })
  })

  it('reads the tab unformatted, with the read-write Sheets scope', async () => {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify(keyFile)
    process.env.URBAN_SHEET_ID = 'sheet123'
    const urls: string[] = []
    vi.stubGlobal('fetch', async (url: string, init: { body?: unknown }) => {
      urls.push(url)
      if (url.includes('oauth2')) {
        const claims = JSON.parse(Buffer.from(new URLSearchParams(String(init.body)).get('assertion')!.split('.')[1]!, 'base64url').toString())
        expect(claims.scope).toBe('https://www.googleapis.com/auth/spreadsheets')
        return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }))
      }
      return new Response(JSON.stringify({ values: [HEADER, ['יזם', 'תל אביב', 'רחוב 1', 10, 10, 1000, 10000, 'חתום', 'יעל', '3-27']] }))
    })
    const r = await getUrbanSheet()
    expect(r.state).toBe('ok')
    if (r.state !== 'ok') return
    expect(r.data.projects).toHaveLength(1)
    expect(r.data.projects[0]).toMatchObject({ developer: 'יזם', label: 'רחוב 1', letterDate: { from: '2027-03-01' } })
    const read = decodeURIComponent(urls[1]!)
    expect(read).toContain("/sheet123/values/'לפי מועד מכתב פינוי'!A:AZ")
    expect(read).toContain('valueRenderOption=UNFORMATTED_VALUE')
    expect(read).toContain('dateTimeRenderOption=SERIAL_NUMBER')
  })

  it('a 403 says to share the sheet with the service account; a tab with no developer column is an error, not zero projects', async () => {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify(keyFile)
    vi.stubGlobal('fetch', async (url: string) => (url.includes('oauth2') ? new Response(JSON.stringify({ access_token: 'tok' })) : new Response(JSON.stringify({ error: { message: 'The caller does not have permission' } }), { status: 403 })))
    const r = await getUrbanSheet()
    expect(r).toMatchObject({ state: 'error' })
    if (r.state === 'error') expect(r.error).toMatch(/share the sheet with the service account/)

    resetSourceCache()
    vi.stubGlobal('fetch', async (url: string) => (url.includes('oauth2') ? new Response(JSON.stringify({ access_token: 'tok' })) : new Response(JSON.stringify({ values: [['a', 'b'], ['1', '2']] }))))
    const r2 = await getUrbanSheet()
    expect(r2.state).toBe('error')
  })

  it('appends ONE row RAW under the current headers, inserting rather than overwriting', async () => {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify(keyFile)
    const posts: { url: string; body: { values: unknown[][] } }[] = []
    vi.stubGlobal('fetch', async (url: string, init: { method?: string; body?: string }) => {
      if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 'tok' }))
      if (init.method === 'POST') {
        posts.push({ url, body: JSON.parse(init.body!) })
        return new Response(JSON.stringify({ updates: { updatedRange: "'לפי מועד מכתב פינוי'!A51:O51" } }))
      }
      return new Response(JSON.stringify({ values: [HEADER] }))
    })
    const r = await appendUrbanRow({ developer: 'יזם חדש', project: 'הגפן 4', letterDate: '2027-05', apartments: '12' })
    expect(r.row).toBe(51)
    expect(posts).toHaveLength(1)
    const u = decodeURIComponent(posts[0]!.url)
    expect(u).toContain(':append?')
    expect(u).toContain('valueInputOption=RAW')
    expect(u).toContain('insertDataOption=INSERT_ROWS')
    expect(posts[0]!.body.values).toHaveLength(1)
    expect(posts[0]!.body.values[0]).toEqual(['יזם חדש', '', 'הגפן 4', '', 12, '', '', '', '', '5-27', '', '', '', '', ''])
  })

  it("quotes a tab name with an apostrophe", () => {
    expect(tabRange("Yael's")).toBe("'Yael''s'!A:AZ")
  })
})
