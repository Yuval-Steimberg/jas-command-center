import { authMode } from '@/lib/auth/mode'
import { ForgotForm } from './form'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'שכחתי סיסמה' }

/** Public (under /login, so the middleware lets a signed-out visitor in). Works signed in too: it only sends an email. */
export default function ForgotPasswordPage() {
  const mode = authMode()
  return (
    <main dir="rtl" className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-sm rounded-lg border border-line bg-surface p-5 shadow-card">
        <h1 className="mb-1 text-lg font-semibold">שכחתי סיסמה</h1>
        <p className="mb-4 text-sm text-muted">כותבים את האימייל שאיתו נכנסים, ומקבלים מייל עם קישור לבחירת סיסמה חדשה.</p>
        {mode.kind === 'supabase' ? <ForgotForm /> : <p role="alert" className="text-sm text-muted">איפוס סיסמה פועל רק בכניסה הרגילה של המערכת (לא בכניסת הפיתוח המקומית).</p>}
      </div>
    </main>
  )
}
