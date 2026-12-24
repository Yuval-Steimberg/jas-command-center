import { redirect } from 'next/navigation'
import { authMode } from '@/lib/auth/mode'
import { sessionState } from '@/lib/auth/session'
import { signOut } from './actions'
import { LoginForm } from './form'
import { safeNext } from '@/lib/portal/model'
import { passkeysEnabled } from '@/lib/auth/passkeys'
import { PasskeySignIn } from '@/components/auth/passkey-sign-in'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Sign in · JAS Command Center' }

export default async function LoginPage({ searchParams }: { searchParams?: { next?: string } }) {
  const next = safeNext(searchParams?.next)
  const { session, setupError } = await sessionState()
  if (session) redirect(next ?? '/')
  const mode = authMode()
  // Explicitly off in Supabase = no button. Unknown = offered; Supabase's own refusal is shown.
  const passkeys = mode.kind === 'supabase' && (await passkeysEnabled()) !== false
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          {/* The brand logo (same file as the field app's public/brand/jas-logo.png). Served outside sign-in (middleware matcher). */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/jas-logo.png" alt="Just A Second · ליצור שפע משפע" width={402} height={120} className="h-auto w-64" />
          <h1 dir="rtl" className="text-lg font-semibold">כניסת צוות</h1>
          <p dir="rtl" className="text-sm text-muted">כל אחד נכנס עם המשתמש האישי שלו, ורואה רק את מה שמותר לו.</p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-5 shadow-card">
          {setupError ? (
            <div role="alert" className="mb-4 rounded-md border border-bad/30 bg-bad/5 px-3 py-2 text-sm text-bad">
              <p className="font-medium">Setup problem</p>
              <p className="mt-1">{setupError}</p>
              <form action={signOut} className="mt-2">
                <button className="text-xs underline underline-offset-2">Clear my sign-in and try again</button>
              </form>
            </div>
          ) : null}
          {mode.kind === 'unconfigured' ? (
            <p role="alert" className="text-sm text-muted">{mode.reason}</p>
          ) : (
            <>
              {mode.kind === 'dev' ? <p className="mb-3 rounded-md bg-sunken px-3 py-2 text-xs text-muted">Local development login (owner). Disabled in production builds.</p> : null}
              {passkeys ? <PasskeySignIn next={next} place="top" /> : null}
              <LoginForm askEmail={mode.kind === 'supabase'} next={next} />
              {passkeys ? <PasskeySignIn next={next} place="below" /> : null}
            </>
          )}
        </div>
      </div>
    </main>
  )
}
