import 'server-only'
import { createSign } from 'node:crypto'
import { z } from 'zod'
import { SourceError } from '../http'

/**
 * Google service-account sign-in (JWT bearer grant, signed with node:crypto),
 * shared by the GA4 read (map visitors) and the urban renewal sheet.
 * One token per service account + scope, cached until a minute before it ends.
 */

const serviceAccount = z.object({ client_email: z.string().email(), private_key: z.string().includes('PRIVATE KEY'), token_uri: z.string().url().optional() })
export type ServiceAccount = z.infer<typeof serviceAccount>

/** Accepts the key file as pasted JSON or base64 of it. */
export function parseServiceAccount(raw: string): ServiceAccount {
  const text = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8')
  return serviceAccount.parse(JSON.parse(text))
}

const b64url = (s: string | Buffer) => Buffer.from(s).toString('base64url')

const g = globalThis as unknown as { __ccGoogleTokens?: Map<string, { value: string; expires: number }> }
const tokens = () => (g.__ccGoogleTokens ??= new Map())

export async function googleAccessToken(sa: ServiceAccount, scope: string): Promise<string> {
  const key = `${sa.client_email} ${scope}`
  const hit = tokens().get(key)
  if (hit && hit.expires > Date.now() + 60_000) return hit.value
  const now = Math.floor(Date.now() / 1000)
  const aud = sa.token_uri ?? 'https://oauth2.googleapis.com/token'
  const claims = { iss: sa.client_email, scope, aud, iat: now, exp: now + 3600 }
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify(claims))}`
  const signature = createSign('RSA-SHA256').update(unsigned).sign(sa.private_key)
  const res = await fetch(aud, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(signature)}` }),
    signal: AbortSignal.timeout(10_000),
  })
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string }
  if (!res.ok || !body.access_token) throw new SourceError(`Google sign-in failed: ${body.error_description ?? `HTTP ${res.status}`}`, res.status, null)
  tokens().set(key, { value: body.access_token, expires: Date.now() + (body.expires_in ?? 3600) * 1000 })
  return body.access_token
}
