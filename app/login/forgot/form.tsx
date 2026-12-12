'use client'

import Link from 'next/link'
import { useFormState, useFormStatus } from 'react-dom'
import { requestPasswordReset, type ForgotState } from './actions'

function Submit() {
  const { pending } = useFormStatus()
  return (
    <button disabled={pending} className="h-11 w-full rounded-full bg-brand text-sm font-semibold text-forest transition-colors hover:bg-brand-pressed hover:text-cream disabled:opacity-60">
      {pending ? 'שולחים…' : 'שליחת קישור לאיפוס'}
    </button>
  )
}

export function ForgotForm() {
  const [state, action] = useFormState<ForgotState, FormData>(requestPasswordReset, {})
  if (state.sent) {
    return (
      <div role="status" className="flex flex-col gap-3 text-sm">
        <p className="rounded-md border border-ok/30 bg-ok/5 px-3 py-2 text-ink">
          אם הכתובת רשומה בצוות, נשלח אליה עכשיו מייל עם קישור לבחירת סיסמה חדשה. הקישור טוב לשימוש אחד בלבד.
        </p>
        <ul className="list-disc ps-5 text-muted">
          <li>לא הגיע תוך כמה דקות? כדאי לבדוק בתיקיית הספאם.</li>
          <li>עדיין לא? מבקשים מהבעלים לשלוח קישור חדש ממסך הצוות.</li>
        </ul>
        <Link href="/login" className="inline-flex h-11 items-center justify-center rounded-full border border-line px-4 font-medium text-ink hover:bg-sunken">חזרה לכניסה</Link>
      </div>
    )
  }
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted">האימייל שאיתו נכנסים</span>
        <input name="email" type="email" dir="ltr" autoComplete="username" required className="h-11 rounded-md border border-line bg-surface px-3" />
      </label>
      {state.error ? (
        <p role="alert" className="rounded-md border border-bad/30 bg-bad/5 px-3 py-2 text-sm text-bad">
          {state.error}
        </p>
      ) : null}
      <Submit />
      <Link href="/login" className="inline-flex h-11 items-center justify-center rounded-full px-4 text-sm text-muted underline-offset-4 hover:underline">חזרה לכניסה</Link>
    </form>
  )
}
