import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fakeServer, resetSourceCache, type Req } from './fake-server'
import { getOpsStore } from '@/lib/ops'
import { emptyData } from '@/lib/ops/memory'
import { getSalesStore } from '@/lib/sales/store'
import { getTerminalStore } from '@/lib/sales/terminal-store'
import { saleMoney } from '@/lib/sales/model'
import { createShopSale } from '@/lib/sales/service'
import { cancelTerminalCharge, growRefundsFor, receiveServerUpdate, refundOnGrow, startTerminalCharge, terminalView } from '@/lib/sales/terminal'

/**
 * The shop's Grow terminal against a fake Grow and the in-memory store:
 * pushing an amount records nothing; Grow's server update records exactly what
 * was charged, once, approves it, and reaches the sale's balance and the
 * customer's timeline.
 */
const actor = { email: 'seller@jas.test', name: 'Seller' }
const g = globalThis as unknown as { __ccOpsData?: ReturnType<typeof emptyData> }
const SECRET = 'w'.repeat(32)
const KEYS = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'WEBSITE_URL', 'GROW_API_URL', 'GROW_API_PATH', 'GROW_USER_ID', 'GROW_API_KEY', 'GROW_TERMINAL_PAGE_CODE', 'GROW_TERMINAL_DEVICES', 'GROW_WEBHOOK_SECRET', 'GROW_REFUNDS']

let closers: (() => Promise<void>)[] = []
beforeEach(() => {
  resetSourceCache()
  g.__ccOpsData = emptyData()
  for (const k of KEYS) delete process.env[k]
  // Dev sign-in mode: audit rows go to memory, as everywhere else in these tests.
  Object.assign(process.env, { CC_DEV_PASSWORD: 'pw', CC_SESSION_SECRET: 'x'.repeat(40) })
})
afterEach(async () => {
  await Promise.all(closers.map((c) => c()))
  closers = []
})

async function grow(opts: { refuse?: string; approveFails?: boolean; refundRefuse?: string } = {}) {
  const s = await fakeServer((r: Req) => {
    const f = Object.fromEntries(new URLSearchParams(r.body))
    if (r.path.endsWith('/createPaymentProcess')) {
      if (opts.refuse) return { status: 200, body: { status: 0, err: { message: opts.refuse } } }
      return { status: 200, body: { status: 1, data: { url: `https://grow.test/pos/${f.cField1}`, processId: `p-${f.cField1}`, processToken: 'pt' } } }
    }
    if (r.path.endsWith('/refundTransaction')) return { status: 200, body: opts.refundRefuse ? { status: 0, err: { message: opts.refundRefuse } } : { status: 1, data: { refundId: `R-${f.transactionId}` } } }
    if (r.path.endsWith('/approveTransaction')) return { status: 200, body: opts.approveFails ? { status: 0, err: { message: 'nope' } } : { status: 1, data: {} } }
    return { status: 404, body: {} }
  })
  closers.push(s.close)
  Object.assign(process.env, {
    GROW_API_URL: s.url, GROW_API_PATH: '/api/light/server/1.0', GROW_USER_ID: 'u1', GROW_TERMINAL_PAGE_CODE: 'pos-page',
    GROW_TERMINAL_DEVICES: 'Counter:dk-counter,Phone:dk-phone', GROW_WEBHOOK_SECRET: SECRET,
  })
  return s
}

async function sale(priceMinor = 50000, contact = true) {
  const it = await getOpsStore().createItem({ title: 'כורסה', priceMinor, createdBy: actor.email }, { actorEmail: actor.email })
  const c = contact ? await getOpsStore().createContact({ fullName: 'Noa Cohen', phone: '0501234567', email: null, roles: ['customer'], source: 'in_store' }) : null
  const r = await createShopSale({ contactId: c?.id ?? null, note: null, lines: [{ itemId: it.id, quantity: 1, unitPriceMinor: priceMinor, fulfilment: 'pickup' }] }, `req-${it.id}`, actor)
  if (!r.ok) throw new Error(r.message)
  return { sale: r.sale, contactId: c?.id ?? null }
}

const form = (o: Record<string, string>) => new URLSearchParams(Object.entries(o).map(([k, v]) => [k === 'status' ? k : k === 'cField1' ? 'data[customFields][cField1]' : `data[${k}]`, v])).toString()
const update = (body: string, token: string | null = SECRET) => receiveServerUpdate(body, 'application/x-www-form-urlencoded', token)
const money = async (id: string) => { const d = (await getSalesStore().getSale(id))!; return { ...saleMoney(d.sale, d.lines, d.payments), payments: d.payments } }

describe('off until configured', () => {
  it('refuses to charge, names what is missing, and the webhook does not exist', async () => {
    const { sale: s } = await sale()
    // The shop's Grow account ids are built in; the webhook secret never is.
    expect(await startTerminalCharge(s.id, 50000, null, 'r-1', actor)).toMatchObject({ ok: false, message: expect.stringContaining('GROW_WEBHOOK_SECRET') })
    expect(await terminalView(s.id)).toMatchObject({ on: false, missing: ['GROW_WEBHOOK_SECRET (24+ characters)'] })
    expect((await update('x=1')).status).toBe(404)
  })
})

describe('a charge on the terminal', () => {
  it('pushes the balance to the chosen device, records the payment once from the server update, and approves it', async () => {
    const grow_ = await grow()
    const { sale: s, contactId } = await sale()
    const r = await startTerminalCharge(s.id, 50000, 'Phone', 'r-1', actor)
    expect(r).toMatchObject({ ok: true })
    const sent = Object.fromEntries(new URLSearchParams(grow_.seen[0]!.body))
    expect(sent).toMatchObject({ pageCode: 'pos-page', userId: 'u1', deviceKey: 'dk-phone', sum: '500.00', 'pageField[fullName]': 'Noa Cohen', 'pageField[phone]': '0501234567' })
    expect(sent.notifyUrl).toContain(`/api/webhooks/grow?token=${SECRET}`)
    const [charge] = await getTerminalStore().forSale(s.id)
    expect(charge).toMatchObject({ status: 'sent', device: 'Phone', url: `https://grow.test/pos/${charge!.id}` })
    // Pushing moved no money.
    expect((await money(s.id)).paidMinor).toBe(0)

    // A second push while the first waits is refused; the same form replays.
    expect(await startTerminalCharge(s.id, 50000, null, 'r-2', actor)).toMatchObject({ ok: false, message: expect.stringContaining('already waiting') })
    expect(await startTerminalCharge(s.id, 50000, 'Phone', 'r-1', actor)).toMatchObject({ ok: true, message: expect.stringContaining('Already sent') })

    expect((await update('x=1', 'wrong'.padEnd(32, 'x'))).status).toBe(401)
    const body = form({ status: '1', processId: `p-${charge!.id}`, transactionId: 'T-9001', transactionToken: 'tt', asmachta: '123456', cardSuffix: '4242', paymentSum: '500', statusCode: '2', cField1: charge!.id })
    expect(await update(body)).toMatchObject({ status: 200, body: { paid: true, replay: false } })
    expect(await update(body)).toMatchObject({ status: 200, body: { paid: true, replay: true } })

    const m = await money(s.id)
    expect(m).toMatchObject({ paidMinor: 50000, balanceMinor: 0, state: 'paid' })
    expect(m.payments).toHaveLength(1)
    expect(m.payments[0]).toMatchObject({ method: 'card', requestId: 'grow:T-9001', note: expect.stringContaining('****4242') })
    expect((await getTerminalStore().get(charge!.id))).toMatchObject({ status: 'paid', transactionId: 'T-9001', paidMinor: 50000, approvedAt: expect.any(String), approveError: null })
    const approve = grow_.seen.filter((x) => x.path.endsWith('/approveTransaction'))
    expect(approve).toHaveLength(1)
    expect(Object.fromEntries(new URLSearchParams(approve[0]!.body))).toMatchObject({ userId: 'u1', pageCode: 'pos-page', transactionId: 'T-9001', transactionToken: 'tt' })
    const timeline = (await getOpsStore().listInteractions({ contactId: contactId! })).map((i) => i.summary)
    expect(timeline.filter((t) => t.includes('Paid ₪500 by card on the shop terminal (S-00001)'))).toHaveLength(1)
  })

  it('checkout fast path: a sale just created pushes without re-reading it, returns the link, and still refuses more than its total', async () => {
    const grow_ = await grow()
    const { sale: s } = await sale()
    expect(await startTerminalCharge(s.id, 50001, null, 'r-fast-0', actor, { newSale: s })).toMatchObject({ ok: false, message: expect.stringContaining('still to pay') })
    const r = await startTerminalCharge(s.id, 50000, 'Counter', 'r-fast', actor, { newSale: s })
    const [charge] = await getTerminalStore().forSale(s.id)
    expect(r).toMatchObject({ ok: true, url: `https://grow.test/pos/${charge!.id}` })
    expect(Object.fromEntries(new URLSearchParams(grow_.seen[0]!.body))).toMatchObject({ deviceKey: 'dk-counter', 'pageField[fullName]': 'Noa Cohen', 'pageField[phone]': '0501234567' })
    // The same request again (a repeated tap) replays the charge and hands back the same link: Grow is asked once.
    expect(await startTerminalCharge(s.id, 50000, 'Counter', 'r-fast', actor, { newSale: s })).toMatchObject({ ok: true, url: r.url, message: expect.stringContaining('Already sent') })
    expect(grow_.seen.filter((x) => x.path.endsWith('/createPaymentProcess'))).toHaveLength(1)
    // A hint for another sale is ignored: the full checks run.
    const other = await sale(50000, false)
    expect(await startTerminalCharge(other.sale.id, 50000, null, 'r-other', actor, { newSale: s })).toMatchObject({ ok: true })
  })

  it('finds the charge by processId when the update carries no custom field, and ignores sales that are not ours', async () => {
    await grow()
    const { sale: s } = await sale(10000, false)
    await startTerminalCharge(s.id, 10000, null, 'r-1', actor)
    const [c] = await getTerminalStore().forSale(s.id)
    expect(await update(JSON.stringify({ transactionCode: 'W-1', paymentSum: '80', payerEmail: 'x@y.z' }))).toMatchObject({ status: 200, body: { ignored: expect.any(String) } })
    expect(await update(form({ processId: c!.processId!, transactionId: 'T-2', paymentSum: '100' }))).toMatchObject({ body: { paid: true } })
    expect((await money(s.id)).state).toBe('paid')
  })

  it('records what Grow says was charged, and a payment that arrives after a cancel or a failure', async () => {
    await grow()
    const { sale: s } = await sale(30000, false)
    await startTerminalCharge(s.id, 30000, null, 'r-1', actor)
    const [c] = await getTerminalStore().forSale(s.id)
    expect(await update(form({ cField1: c!.id, statusCode: '3', paymentSum: '300' }))).toMatchObject({ body: { paid: false } })
    expect((await getTerminalStore().get(c!.id))!.status).toBe('failed')
    expect(await cancelTerminalCharge(c!.id)).toMatchObject({ ok: false })

    await startTerminalCharge(s.id, 30000, null, 'r-2', actor)
    const c2 = (await getTerminalStore().forSale(s.id)).find((x) => x.requestId === 'r-2')!
    expect(await cancelTerminalCharge(c2.id)).toMatchObject({ ok: true })
    // The customer paid anyway, a different amount: the money is the truth.
    await update(form({ cField1: c2.id, transactionId: 'T-3', paymentSum: '250', asmachta: '9' }))
    expect(await getTerminalStore().get(c2.id)).toMatchObject({ status: 'paid', paidMinor: 25000 })
    expect(await money(s.id)).toMatchObject({ paidMinor: 25000, balanceMinor: 5000, state: 'deposit' })
    expect((await money(s.id)).payments[0]!.note).toContain('sent ₪300')
  })

  it('keeps a Grow refusal on the charge, refuses more than the balance, and shows a failed approve', async () => {
    await grow({ refuse: 'deviceKey לא תקין' })
    const { sale: s } = await sale(20000, false)
    expect(await startTerminalCharge(s.id, 20001, null, 'r-0', actor)).toMatchObject({ ok: false, message: expect.stringContaining('still to pay') })
    expect(await startTerminalCharge(s.id, 20000, null, 'r-1', actor)).toMatchObject({ ok: false, message: expect.stringContaining('deviceKey לא תקין') })
    expect((await getTerminalStore().forSale(s.id))[0]).toMatchObject({ status: 'failed', error: 'deviceKey לא תקין' })

    await grow({ approveFails: true })
    await startTerminalCharge(s.id, 20000, null, 'r-2', actor)
    const c = (await getTerminalStore().forSale(s.id)).find((x) => x.requestId === 'r-2')!
    await update(form({ cField1: c.id, transactionId: 'T-4', paymentSum: '200' }))
    expect(await getTerminalStore().get(c.id)).toMatchObject({ status: 'paid', approvedAt: null, approveError: 'nope' })
    expect((await money(s.id)).state).toBe('paid')
  })
})

describe('card refund through Grow (refundTransaction)', () => {
  async function paid(opts: { token?: boolean } = {}) {
    const fake = await grow()
    const { sale: s } = await sale()
    await startTerminalCharge(s.id, 50000, null, `r-${s.id}`, actor)
    const [charge] = await getTerminalStore().forSale(s.id)
    await update(form({ status: '1', processId: `p-${charge!.id}`, transactionId: 'T-1', ...(opts.token === false ? {} : { transactionToken: 'tok-1' }), asmachta: '555', cardSuffix: '4242', paymentSum: '500', statusCode: '2', cField1: charge!.id }))
    return { fake, s, charge: charge! }
  }

  it('is off by default, and in test mode only for the owner', async () => {
    await grow()
    expect(growRefundsFor('owner')).toBe(false)
    process.env.GROW_REFUNDS = 'test'
    expect(growRefundsFor('owner')).toBe(true)
    expect(growRefundsFor('seller')).toBe(false)
    process.env.GROW_REFUNDS = 'on'
    expect(growRefundsFor('seller')).toBe(true)
  })

  it('refunds the whole charge, records it only after Grow confirmed, and never twice for one form', async () => {
    const { fake, s } = await paid()
    const r = await refundOnGrow(s.id, 50000, 'k-1', actor)
    expect(r).toMatchObject({ ok: true, refundId: 'R-T-1' })
    const sent = Object.fromEntries(new URLSearchParams(fake.seen.find((x) => x.path.endsWith('/refundTransaction'))!.body))
    expect(sent).toMatchObject({ userId: 'u1', pageCode: 'pos-page', transactionId: 'T-1', transactionToken: 'tok-1', refundSum: '500.00' })
    const m = await money(s.id)
    expect(m.paidMinor).toBe(0)
    expect(m.payments.at(-1)).toMatchObject({ amountMinor: -50000, method: 'card', note: expect.stringContaining('זיכוי Grow') })
    // Nothing left on that charge to give back.
    expect(await refundOnGrow(s.id, 1000, 'k-2', actor)).toMatchObject({ ok: false })
    expect(fake.seen.filter((x) => x.path.endsWith('/refundTransaction'))).toHaveLength(1)
  })

  it('refuses a partial refund on the day of the sale, and records nothing when Grow refuses', async () => {
    const { fake, s } = await paid()
    expect(await refundOnGrow(s.id, 20000, 'k-1', actor)).toMatchObject({ ok: false, message: expect.stringContaining('מהיום שאחרי') })
    expect(fake.seen.filter((x) => x.path.endsWith('/refundTransaction'))).toHaveLength(0)
    await closers.pop()!()
    const refusing = await grow({ refundRefuse: 'אין יתרה' })
    void refusing
    expect(await refundOnGrow(s.id, 50000, 'k-1', actor)).toMatchObject({ ok: false, message: expect.stringContaining('אין יתרה') })
    expect((await money(s.id)).paidMinor).toBe(50000)
  })

  it('does not call Grow when the update carried no transactionToken', async () => {
    const { fake, s } = await paid({ token: false })
    expect(await refundOnGrow(s.id, 50000, 'k-1', actor)).toMatchObject({ ok: false, message: expect.stringContaining('ידנית') })
    expect(fake.seen.filter((x) => x.path.endsWith('/refundTransaction'))).toHaveLength(0)
  })
})
