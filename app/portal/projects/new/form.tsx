'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useFormState, useFormStatus } from 'react-dom'
import { ExternalLink } from 'lucide-react'
import { FieldHe, Outcome } from '@/components/portal/he-form'
import { areaCls, fieldCls, pillQuiet } from '@/components/portal/page-shell'
import type { HeState } from '@/lib/portal/he-messages'
import { createProjectHe } from '../actions'

type IdentityField = { key: string; label: string; type: 'text' | 'number' | 'date' | 'multiline'; section: string }

function Submit() {
  const { pending } = useFormStatus()
  return <button disabled={pending} className="inline-flex h-11 items-center rounded-full bg-forest px-6 text-sm font-bold text-cream hover:bg-forest/90 disabled:opacity-60">{pending ? 'פותח…' : 'פתיחת הפרויקט'}</button>
}

/**
 * The field app's own new-project form, in the portal: name and place (the
 * field app's own Hebrew labels), then the buildings. Every building and
 * apartment is created empty, waiting to be mapped; the plan is said before
 * anything is created.
 */
export function NewProjectFormHe({ fields, maxBuildings, maxPerEntrance, appUrl }: { fields: IdentityField[]; maxBuildings: number; maxPerEntrance: number; appUrl: string | null }) {
  const [state, action] = useFormState<HeState & { id?: string }, FormData>(createProjectHe, {})
  const [entrances, setEntrances] = useState(1)
  const [rows, setRows] = useState([{ n: '1', a: 0 }])
  const shown = fields.filter((f) => ['זיהוי', 'מיקום'].includes(f.section) && f.key !== 'entrance_count' && f.key !== 'building_count')
  const sections = [...new Set(shown.map((f) => f.section))]
  const total = rows.reduce((t, r) => t + (r.a || 0) * Math.max(1, entrances), 0)

  if (state.ok) {
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-ok/30 bg-ok/5 p-5">
        <p className="text-base font-bold text-ok">{state.message}</p>
        <div className="flex flex-wrap gap-2">
          {appUrl && state.id ? <a href={`${appUrl}/projects/${state.id}`} target="_blank" rel="noreferrer" className={pillQuiet}>פתיחה באפליקציה<ExternalLink aria-label="נפתח בלשונית חדשה" className="size-4" /></a> : null}
          <Link href="/portal/projects" className={pillQuiet}>לכל הפרויקטים</Link>
        </div>
      </div>
    )
  }

  return (
    <form action={action} className="flex flex-col gap-6">
      {sections.map((s) => (
        <fieldset key={s} className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 text-lg font-bold text-ink">{s}</legend>
          {shown.filter((f) => f.section === s).map((f) => (
            <FieldHe key={f.key} label={f.label} wide={f.type === 'multiline'}>
              {f.type === 'multiline'
                ? <textarea name={`identity.${f.key}`} maxLength={4000} dir="auto" className={areaCls} />
                : <input name={`identity.${f.key}`} type={f.type} required={f.key === 'name'} dir="auto" className={fieldCls} />}
            </FieldHe>
          ))}
        </fieldset>
      ))}
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-bold text-ink">בניינים ודירות</legend>
        <FieldHe label="כמה כניסות יש בכל בניין">
          <input name="identity.entrance_count" type="number" min={1} max={9} value={entrances} onChange={(e) => setEntrances(Math.max(1, Number(e.target.value) || 1))} className={`${fieldCls} w-28`} />
        </FieldHe>
        <input type="hidden" name="identity.building_count" value={String(rows.length)} />
        {rows.map((r, i) => (
          <div key={i} className="flex flex-wrap items-end gap-3 rounded-md bg-sunken p-3">
            <FieldHe label={`בניין ${i + 1}: מספר הבית`}>
              <input name="building_number" required maxLength={40} value={r.n} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, n: e.target.value } : x)))} dir="auto" className={`${fieldCls} w-32`} />
            </FieldHe>
            <FieldHe label={entrances > 1 ? 'דירות בכל כניסה' : 'כמה דירות בבניין'}>
              <input name="building_apartments" type="number" min={0} max={maxPerEntrance} value={r.a} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, a: Number(e.target.value) || 0 } : x)))} className={`${fieldCls} w-28`} />
            </FieldHe>
            {rows.length > 1 ? <button type="button" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="h-11 rounded-full border border-line bg-surface px-4 text-sm hover:bg-sunken">הסרת הבניין</button> : null}
          </div>
        ))}
        {rows.length < maxBuildings ? (
          <button type="button" onClick={() => setRows([...rows, { n: String(rows.length + 1), a: rows.at(-1)?.a ?? 0 }])} className="h-11 w-fit rounded-full border border-line bg-surface px-5 text-sm font-medium hover:bg-sunken">הוספת בניין</button>
        ) : null}
        <p className="text-base text-ink">ייפתחו <b>{rows.length}</b> בניינים ו-<b>{total}</b> דירות, ריקים ומחכים למיפוי.</p>
      </fieldset>
      <div className="flex flex-col gap-2"><div><Submit /></div><Outcome state={state} /></div>
    </form>
  )
}
