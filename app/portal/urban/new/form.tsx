'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useFormState } from 'react-dom'
import { FieldHe, HeSubmit, Outcome } from '@/components/portal/he-form'
import { areaCls, fieldCls, pillQuiet } from '@/components/portal/page-shell'
import type { HeState } from '@/lib/portal/he-messages'
import { cn } from '@/lib/cn'
import { addUrbanRow } from '../actions'

/**
 * A project (developer + place + dates) or a developer alone (a name, so the
 * relationship can be followed before there is a project). Existing names are
 * offered as suggestions, so "תדהר" is not typed a second way.
 */
export function NewUrbanForm({ developers, cities, statuses, internalHeaders }: { developers: string[]; cities: string[]; statuses: string[]; internalHeaders: string[] }) {
  const [state, action] = useFormState<HeState, FormData>(addUrbanRow, {})
  const [kind, setKind] = useState<'project' | 'developer'>('project')
  const [key, setKey] = useState(0)
  const [dismissed, setDismissed] = useState<number | undefined>()

  if (state.ok && state.at !== dismissed) {
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-ok/30 bg-ok/5 p-5">
        <p className="text-base font-bold text-ok">{state.message}</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/portal/urban" className={pillQuiet}>לתוכנית העבודה</Link>
          <button type="button" onClick={() => { setKey((k) => k + 1); setDismissed(state.at) }} className={pillQuiet}>הוספה נוספת</button>
        </div>
      </div>
    )
  }

  return (
    <form key={key} action={action} className="flex flex-col gap-5">
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-2 text-sm font-medium text-ink">מה מוסיפים</legend>
        {(['project', 'developer'] as const).map((k) => (
          <label key={k} className={cn('inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-bold', kind === k ? 'border-forest bg-forest text-cream' : 'border-line bg-surface text-ink')}>
            <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
            {k === 'project' ? 'פרויקט' : 'יזם בלי פרויקט עדיין'}
          </label>
        ))}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <FieldHe label="שם היזם" hint={developers.length ? 'בחרו מהרשימה כשהיזם כבר קיים, כדי שלא ייכתב בשתי צורות.' : undefined}>
          <input name="developer" required list="urban-developers" maxLength={120} dir="auto" className={fieldCls} />
        </FieldHe>
        <FieldHe label="עיר">
          <input name="city" list="urban-cities" maxLength={80} dir="auto" className={fieldCls} />
        </FieldHe>
        {kind === 'project' ? (
          <>
            <FieldHe label="כתובת / שם הפרויקט"><input name="project" maxLength={200} dir="auto" className={fieldCls} /></FieldHe>
            <FieldHe label="סטטוס"><input name="status" list="urban-statuses" maxLength={80} dir="auto" className={fieldCls} /></FieldHe>
            <FieldHe label="מספר דירות"><input name="apartmentsTotal" inputMode="numeric" maxLength={40} dir="auto" className={fieldCls} /></FieldHe>
            <FieldHe label="דירות בפועל (לפי החוזה)"><input name="apartments" inputMode="numeric" maxLength={40} dir="auto" className={fieldCls} /></FieldHe>
            <FieldHe label="מועד מכתב פינוי" hint="חודש ושנה. ריק = טרם ידוע."><input name="letterDate" type="month" className={fieldCls} /></FieldHe>
            <FieldHe label="מועד פינוי הדירות" hint="חודש ושנה. ריק = טרם ידוע."><input name="evacuationDate" type="month" className={fieldCls} /></FieldHe>
            <FieldHe label="יועץ בנייה ירוקה"><input name="greenConsultant" maxLength={120} dir="auto" className={fieldCls} /></FieldHe>
            <FieldHe label="מכון התקנים / התעדה"><input name="standardsInstitute" maxLength={120} dir="auto" className={fieldCls} /></FieldHe>
          </>
        ) : (
          <FieldHe label="מצב מול היזם"><input name="status" list="urban-statuses" maxLength={80} dir="auto" className={fieldCls} /></FieldHe>
        )}
      </div>

      {internalHeaders.length ? (
        <fieldset className="grid gap-4 rounded-lg border border-line p-4 sm:grid-cols-2">
          <legend className="px-1 text-sm font-bold text-ink">מידע פנימי (רק את/ה רואה)</legend>
          {internalHeaders.map((h) => (
            <FieldHe key={h} label={h} wide={/הערות/.test(h)}>
              {/הערות/.test(h) ? <textarea name={`extra.${h}`} maxLength={2000} dir="auto" className={areaCls} /> : <input name={`extra.${h}`} maxLength={200} dir="auto" className={fieldCls} />}
            </FieldHe>
          ))}
        </fieldset>
      ) : null}

      <datalist id="urban-developers">{developers.map((d) => <option key={d} value={d} />)}</datalist>
      <datalist id="urban-cities">{cities.map((c) => <option key={c} value={c} />)}</datalist>
      <datalist id="urban-statuses">{statuses.map((st) => <option key={st} value={st} />)}</datalist>

      <div><HeSubmit label="הוספה לגיליון" busy="מוסיף…" tone="primary" /></div>
      {state.ok ? null : <Outcome state={state} />}
    </form>
  )
}
