import { otpType } from '@/lib/auth/auth-link'
import { SetPasswordForm } from './form'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'בחירת סיסמה' }

export default function SetPasswordPage({ searchParams }: { searchParams?: { token_hash?: string; type?: string } }) {
  const tokenHash = typeof searchParams?.token_hash === 'string' ? searchParams.token_hash.slice(0, 400) : null
  return (
    <main dir="rtl" className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-sm rounded-lg border border-line bg-surface p-5 shadow-card">
        <h1 className="mb-1 text-lg font-semibold">בחירת סיסמה חדשה</h1>
        <p className="mb-4 text-sm text-muted">בוחרים את הסיסמה שאיתה תיכנסו לפורטל הצוות ולמערכת הניהול.</p>
        <SetPasswordForm tokenHash={tokenHash} otpType={otpType(searchParams?.type)} />
      </div>
    </main>
  )
}
