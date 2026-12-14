import Anthropic from '@anthropic-ai/sdk'

/**
 * The one way this app builds an Anthropic client. An organisation-level key
 * (one not created inside a workspace) is refused with a 400 unless every
 * request names a workspace, so ANTHROPIC_WORKSPACE_ID, when set, is sent as
 * the `anthropic-workspace-id` header. A workspace-scoped key needs nothing.
 */
export function anthropicClient(o: { apiKey: string; workspaceId?: string; timeout: number }): Anthropic {
  return new Anthropic({
    apiKey: o.apiKey,
    timeout: o.timeout,
    maxRetries: 1,
    ...(o.workspaceId ? { defaultHeaders: { 'anthropic-workspace-id': o.workspaceId } } : {}),
  })
}

export type AiErrorCode = 'workspace' | 'key' | 'rate' | 'timeout' | 'unreachable' | 'service'

/** Classifies an SDK error without exposing its body (raw JSON never reaches a screen). */
export function aiErrorCode(e: unknown): AiErrorCode {
  if (e instanceof Anthropic.BadRequestError && /workspace/i.test(e.message)) return 'workspace'
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return 'key'
  if (e instanceof Anthropic.RateLimitError) return 'rate'
  if (e instanceof Anthropic.APIConnectionTimeoutError) return 'timeout'
  if (e instanceof Anthropic.APIConnectionError) return 'unreachable'
  return 'service'
}

/** The model the photo intake already runs on with the same key; the last resort when the chat model is refused. */
export const BACKUP_CHAT_MODEL = 'claude-sonnet-5-5'

type BetaCreate = (params: Anthropic.Beta.MessageCreateParamsNonStreaming) => Promise<Anthropic.Beta.BetaMessage>

/** "400 invalid_request_error: …" — the API's own reason, short, for the server log and the audit row. Never a key or a body. */
export function apiErrorDetail(e: unknown): string | null {
  if (!(e instanceof Anthropic.APIError)) return null
  const err = (e.error as { error?: { type?: string; message?: string } } | undefined)?.error
  const text = `${e.status ?? '?'} ${err?.type ?? ''}: ${err?.message ?? e.message}`.replace(/\s+/g, ' ').trim()
  return text.slice(0, 300)
}

/** A request the API refused as such (400/404), not a key, rate or network problem, and not the workspace header. */
function refusedRequest(e: unknown): boolean {
  if (e instanceof Anthropic.BadRequestError) return !/workspace/i.test(e.message)
  return e instanceof Anthropic.NotFoundError
}

/**
 * Wraps `client.beta.messages.create` for the chat features (assistant, portal
 * change chat, schedule assistant). Production refused every one of their
 * requests with a 400 for weeks (27 Oct – 14 Dec 2026) while the photo intake,
 * on the same key without the server-side fallback beta, kept working, and the
 * screens only ever said "error". So:
 * 1. send the request as built (server-side refusal fallback included);
 * 2. on a 400/404, log the API's reason and send it again without `betas` /
 *    `fallbacks` (a refusal still comes back as stop_reason "refusal", which every
 *    caller already handles);
 * 3. if that is refused too, once more on BACKUP_CHAT_MODEL.
 * Anything else (key, rate limit, timeout, network) is thrown as it came.
 */
export function resilientCreate(client: Anthropic, log: (line: string) => void = (l) => console.error(l)): BetaCreate {
  const create: BetaCreate = (p) => client.beta.messages.create(p)
  return async (params) => {
    try {
      return await create(params)
    } catch (first) {
      if (!refusedRequest(first)) throw first
      log(`[anthropic] ${params.model} refused with fallbacks: ${apiErrorDetail(first)}`)
      const { betas: _betas, fallbacks: _fallbacks, ...plain } = params as Anthropic.Beta.MessageCreateParamsNonStreaming & { fallbacks?: unknown }
      try {
        return await create(plain as Anthropic.Beta.MessageCreateParamsNonStreaming)
      } catch (second) {
        if (!refusedRequest(second) || params.model === BACKUP_CHAT_MODEL) throw second
        log(`[anthropic] ${params.model} refused without fallbacks: ${apiErrorDetail(second)}; trying ${BACKUP_CHAT_MODEL}`)
        return create({ ...(plain as Anthropic.Beta.MessageCreateParamsNonStreaming), model: BACKUP_CHAT_MODEL })
      }
    }
  }
}
