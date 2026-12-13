'use client'

import { useFormState, useFormStatus } from 'react-dom'
import { cn } from '@/lib/cn'
import { deleteHe, inviteHe, resendHe, setActiveHe, setPlaceHe, setRoleHe, type StaffStateHe } from './actions'

type Opt = { id: string; label: string }

const field = 'h-11 w-full rounded-md border border-line bg-surface px-3 text-base text-ink focus:border-forest focus:outline-none'
const btn = 'inline-flex h-11 items-center justify-center rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-sunken disabled:opacity-60'

function Submit({ label, busy, tone = 'plain' }: { label: string; busy: string; tone?: 'plain' | 'primary' | 'danger' }) {
  const { pending } = useFormStatus()
  return (
    <button disabled={pending} className={cn(btn, tone === 'primary' && 'border-forest bg-forest font-bold text-cream hover:bg-forest/90', tone === 'danger' && 'border-bad/40 text-bad hover:bg-bad/10')}>
      {pending ? busy : label}
    </button>
  )
}

function Result({ state }: { state: StaffStateHe }) {
  return state.message ? <p role="status" className={cn('text-sm', state.ok ? 'text-ok' : 'text-bad')}>{state.message}</p> : null
}

export function InviteFormHe({ roles }: { roles: Opt[] }) {
  const [state, action] = useFormState<StaffStateHe, FormData>(inviteHe, {})
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm text-muted">שם מלא<input name="name" required maxLength={100} dir="auto" autoComplete="off" className={field} /></label>
        <label className="flex flex-col gap-1 text-sm text-muted">מייל<input name="email" type="email" required maxLength={200} dir="ltr" autoComplete="off" className={field} /></label>
        <label className="flex flex-col gap-1 text-sm text-muted">תפקיד
          <select name="role" defaultValue="seller" className={field}>{roles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select>
        </label>
      </div>
      <div><Submit label="שליחת הזמנה" busy="שולח…" tone="primary" /></div>
      <Result state={state} />
    </form>
  )
}

export function RoleFormHe({ id, name, role, roles }: { id: string; name: string; role: string | null; roles: Opt[] }) {
  const [state, action] = useFormState<StaffStateHe, FormData>(setRoleHe, {})
  return (
    <form action={action} onSubmit={(e) => { const to = roles.find((r) => r.id === new FormData(e.currentTarget).get('role'))?.label; if (!window.confirm(`לשנות את התפקיד של ${name} ל"${to}"?`)) e.preventDefault() }} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-56 flex-1 flex-col gap-1 text-sm text-muted">תפקיד חדש
          <select name="role" defaultValue={role ?? ''} className={field}>{role ? null : <option value="">בלי תפקיד</option>}{roles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select>
        </label>
        <Submit label="שמירת תפקיד" busy="שומר…" />
      </div>
      <Result state={state} />
    </form>
  )
}

export function ResendFormHe({ id, name }: { id: string; name: string }) {
  const [state, action] = useFormState<StaffStateHe, FormData>(resendHe, {})
  return (
    <form action={action} onSubmit={(e) => { if (!window.confirm(`לשלוח אל ${name} מייל עם קישור לבחירת סיסמה?`)) e.preventDefault() }} className="flex flex-col gap-1">
      <input type="hidden" name="id" value={id} />
      <Submit label="שליחת קישור כניסה חדש" busy="שולח…" />
      <Result state={state} />
    </form>
  )
}

export function ActiveFormHe({ id, name, active }: { id: string; name: string; active: boolean }) {
  const [state, action] = useFormState<StaffStateHe, FormData>(setActiveHe, {})
  return (
    <form action={action} onSubmit={(e) => { if (!window.confirm(active ? `לחסום את הגישה של ${name}? הוא/היא לא יוכל/תוכל להיכנס עד שתחזירו.` : `להחזיר ל${name} את הגישה?`)) e.preventDefault() }} className="flex flex-col gap-1">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="active" value={String(!active)} />
      <Submit label={active ? 'חסימת גישה' : 'החזרת גישה'} busy="שומר…" />
      <Result state={state} />
    </form>
  )
}

export function DeleteFormHe({ id, name }: { id: string; name: string }) {
  const [state, action] = useFormState<StaffStateHe, FormData>(deleteHe, {})
  return (
    <form action={action} onSubmit={(e) => { if (!window.confirm(`למחוק את ${name} לצמיתות?\n\nהכניסה שלו/ה למערכת נמחקת ואי אפשר לבטל. מכירות, הערות ויומן השינויים שומרים את המייל.\nכדי רק לעצור כניסה, עדיף "חסימת גישה".`)) e.preventDefault() }} className="flex flex-col gap-1">
      <input type="hidden" name="id" value={id} />
      <Submit label="מחיקה" busy="מוחק…" tone="danger" />
      <Result state={state} />
    </form>
  )
}

export function PlaceFormHe({ location, profile, on, label, people, access }: { location: string; profile?: string; on: boolean; label: string; people?: Opt[]; access?: 'schedule' | 'view' }) {
  const [state, action] = useFormState<StaffStateHe, FormData>(setPlaceHe, {})
  return (
    <form action={action} className="flex flex-col gap-1">
      <input type="hidden" name="location" value={location} />
      <input type="hidden" name="on" value={on ? '1' : '0'} />
      {access && !people ? <input type="hidden" name="access" value={access} /> : null}
      <div className="flex flex-wrap items-end gap-2">
        {people ? (
          <>
            <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm text-muted">מי
              <select name="profile" required defaultValue="" className={field}><option value="" disabled>בחירת אדם…</option>{people.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
            </label>
            <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm text-muted">מה מותר
              <select name="access" defaultValue="schedule" className={field}>
                <option value="schedule">משבץ/ת (משנה את הלוח)</option>
                <option value="view">מנהל/ת מקום (רק רואה)</option>
              </select>
            </label>
          </>
        ) : <input type="hidden" name="profile" value={profile} />}
        <Submit label={label} busy="שומר…" />
      </div>
      <Result state={state} />
    </form>
  )
}
