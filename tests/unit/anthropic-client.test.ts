import { describe, expect, it } from 'vitest'
import Anthropic from '@anthropic-ai/sdk'
import { aiErrorCode, anthropicClient, apiErrorDetail, BACKUP_CHAT_MODEL, resilientCreate } from '@/lib/anthropic'

const WORKSPACE_BODY = { type: 'error', error: { type: 'invalid_request_error', message: 'This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header with the ID of the workspace to use.' } }

describe('anthropicClient', () => {
  it('sends anthropic-workspace-id only when a workspace is configured', async () => {
    const seen: (string | null)[] = []
    const fetch = async (_url: unknown, init?: RequestInit) => {
      seen.push(new Headers(init?.headers).get('anthropic-workspace-id'))
      return new Response(JSON.stringify(WORKSPACE_BODY), { status: 400, headers: { 'content-type': 'application/json' } })
    }
    for (const workspaceId of ['wrkspc_123', undefined]) {
      const client = anthropicClient({ apiKey: 'k', workspaceId, timeout: 1000 }).withOptions({ fetch, maxRetries: 0 })
      await client.messages.create({ model: 'm', max_tokens: 1, messages: [{ role: 'user', content: 'x' }] }).catch((e) => expect(aiErrorCode(e)).toBe('workspace'))
    }
    expect(seen).toEqual(['wrkspc_123', null])
  })
})

describe('aiErrorCode', () => {
  const err = (status: number, message: string) => Anthropic.APIError.generate(status, { type: 'error', error: { type: 'x', message } }, message, new Headers())
  it('names the workspace-scope 400 apart from other 400s', () => {
    expect(aiErrorCode(err(400, WORKSPACE_BODY.error.message))).toBe('workspace')
    expect(aiErrorCode(err(400, 'max_tokens too large'))).toBe('service')
  })
  it('classifies key, rate and connection failures', () => {
    expect(aiErrorCode(err(401, 'invalid x-api-key'))).toBe('key')
    expect(aiErrorCode(err(403, 'forbidden'))).toBe('key')
    expect(aiErrorCode(err(429, 'rate limited'))).toBe('rate')
    expect(aiErrorCode(new Anthropic.APIConnectionTimeoutError())).toBe('timeout')
    expect(aiErrorCode(new Anthropic.APIConnectionError({ message: 'down' }))).toBe('unreachable')
    expect(aiErrorCode(new Error('boom'))).toBe('service')
  })
})

describe('resilientCreate', () => {
  const OK = { id: 'msg_1', type: 'message', role: 'assistant', model: 'm', content: [{ type: 'text', text: 'hi' }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  const bad = (message: string) => json(400, { type: 'error', error: { type: 'invalid_request_error', message } })
  const run = async (answers: ((body: Record<string, unknown>) => Response)[]) => {
    const bodies: Record<string, unknown>[] = []
    const betaHeaders: (string | null)[] = []
    const fetch = async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      bodies.push(body)
      betaHeaders.push(new Headers(init?.headers).get('anthropic-beta'))
      return answers[bodies.length - 1]!(body)
    }
    const logs: string[] = []
    const client = anthropicClient({ apiKey: 'k', timeout: 1000 }).withOptions({ fetch, maxRetries: 0 })
    const create = resilientCreate(client, (l) => logs.push(l))
    const params = { model: 'claude-opus-5-5', max_tokens: 10, messages: [{ role: 'user' as const, content: 'x' }], betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } as Anthropic.Beta.MessageCreateParamsNonStreaming
    const out = await create(params).then((r) => ({ ok: true as const, r }), (e: unknown) => ({ ok: false as const, e }))
    return { out, bodies, betaHeaders, logs }
  }

  it('sends the request as built when it is accepted', async () => {
    const { out, bodies, logs } = await run([() => json(200, OK)])
    expect(out.ok).toBe(true)
    expect(bodies).toHaveLength(1)
    expect(bodies[0]!.fallbacks).toBe('default')
    expect(logs).toEqual([])
  })

  it('retries a refused request without the fallback beta, and logs the API reason', async () => {
    const { out, bodies, betaHeaders, logs } = await run([() => bad('fallbacks: not allowed'), () => json(200, OK)])
    expect(out.ok).toBe(true)
    expect(bodies[1]!.fallbacks).toBeUndefined()
    expect(betaHeaders[1] ?? '').not.toContain('server-side-fallback')
    expect(bodies[1]!.model).toBe('claude-opus-5-5')
    expect(logs[0]).toContain('400 invalid_request_error: fallbacks: not allowed')
  })

  it('falls back to the backup model when the plain request is refused too', async () => {
    const { out, bodies } = await run([() => bad('a'), () => bad('b'), () => json(200, OK)])
    expect(out.ok).toBe(true)
    expect(bodies[2]!.model).toBe(BACKUP_CHAT_MODEL)
    expect(bodies[2]!.fallbacks).toBeUndefined()
  })

  it('never retries a key, rate-limit or workspace error', async () => {
    for (const res of [json(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }), json(429, { type: 'error', error: { type: 'rate_limit_error', message: 'slow' } }), json(400, WORKSPACE_BODY)]) {
      const { out, bodies } = await run([() => res])
      expect(out.ok).toBe(false)
      expect(bodies).toHaveLength(1)
    }
  })

  it('apiErrorDetail gives the status, type and message, and nothing for other errors', () => {
    const e = Anthropic.APIError.generate(400, { type: 'error', error: { type: 'invalid_request_error', message: 'nope' } }, 'nope', new Headers())
    expect(apiErrorDetail(e)).toBe('400 invalid_request_error: nope')
    expect(apiErrorDetail(new Error('x'))).toBeNull()
  })
})
