import Link from 'next/link'
import { requirePageAccess } from '@/lib/auth/session'
import { getOpsStore } from '@/lib/ops'
import { loadOps } from '@/lib/ops/guard'
import { locationOptions } from '@/lib/ops/views'
import { listIntakeCandidates } from '@/lib/integrations/furniture/intake'
import { CONDITION_LABEL_HE, FIELD_CONDITION } from '@/lib/inventory/model'
import { formatDayTime } from '@/lib/format'
import { cn } from '@/lib/cn'
import { FieldHe, HeForm, SelectAllHe } from '@/components/portal/he-form'
import { Notice, PortalPage, fieldCls, sourceProblemHe } from '@/components/portal/page-shell'
import { intakeHe } from './actions'

export const dynamic = 'force-dynamic'

/**
 * קליטת איסוף למלאי, in Hebrew, inside the portal (owner, 2026-12-13). The
 * same list and the same intake as the console's /inventory/intake: items a
 * crew marked JAS and ticked collected in the field app, each taken in once.
 */
export default async function PortalIntakePage({ searchParams }: { searchParams?: { project?: string } }) {
  await requirePageAccess('inventory:operate')
  const r = await listIntakeCandidates()
  const ops = await loadOps(async () => {
    const store = getOpsStore()
    const ids = r.state === 'ok' ? r.data.map((x) => x.id) : []
    const [locations, taken] = await Promise.all([store.listLocations(), ids.length ? store.listItems({ furnitureItemIds: ids, limit: 5000 }) : Promise.resolve([])])
    return { locations, taken: new Set(taken.map((i) => i.furnitureItemId!)) }
  })
  const all = r.state === 'ok' && ops.ok ? r.data.filter((x) => !ops.data.taken.has(x.id)) : []
  const projects = [...all.reduce((m, x) => m.set(x.project_id, { name: x.projectName, n: (m.get(x.project_id)?.n ?? 0) + 1 }), new Map<string, { name: string; n: number }>())]
  const project = projects.some(([id]) => id === searchParams?.project) ? searchParams?.project : undefined
  const waiting = project ? all.filter((x) => x.project_id === project) : all

  return (
    <PortalPage title="קליטת איסוף למלאי" intro="פריטים שהצוות סימן JAS וסימן שנאספו באפליקציית המיפוי. מסמנים את מה שהגיע למחסן היום, ולוחצים על קליטה. כל פריט נקלט פעם אחת, עם התמונה, המצב והדירה שממנה הגיע.">
      {r.state !== 'ok' ? <Notice>{sourceProblemHe(r.state, 'אפליקציית המיפוי')}</Notice> : !ops.ok ? <Notice>לא הצלחנו לקרוא את המלאי עכשיו. נסו לרענן בעוד רגע.</Notice> : !all.length ? (
        <p className="text-base text-muted">{r.data.length ? 'כל הפריטים שנאספו כבר במלאי.' : 'עוד אין פריטים שסומנו JAS ונאספו.'}</p>
      ) : (
        <HeForm action={intakeHe} label="קליטה למלאי" busy="קולט…">
          {projects.length > 1 ? (
            <nav aria-label="סינון לפי פרויקט" className="flex flex-wrap gap-2">
              <Link href="/portal/intake" className={cn('inline-flex h-11 items-center rounded-full px-4 text-sm font-medium', !project ? 'bg-sage text-forest' : 'border border-line bg-surface text-ink hover:bg-sunken')}>הכול ({all.length})</Link>
              {projects.map(([id, p]) => <Link key={id} href={`/portal/intake?project=${id}`} dir="auto" className={cn('inline-flex h-11 items-center rounded-full px-4 text-sm font-medium', project === id ? 'bg-sage text-forest' : 'border border-line bg-surface text-ink hover:bg-sunken')}>{p.name} ({p.n})</Link>)}
            </nav>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-4"><SelectAllHe name="fieldItemId" /><span className="text-sm text-muted">עד 100 בכל פעם. מסמנים רק מה שנמצא במחסן היום.</span></div>
          <ul className="flex flex-col divide-y divide-line rounded-lg border border-line bg-surface">
            {waiting.map((x) => {
              const cond = FIELD_CONDITION(x.condition)
              return (
                <li key={x.id}>
                  <label className="flex min-h-16 cursor-pointer items-center gap-3 px-4 py-2">
                    <input type="checkbox" name="fieldItemId" value={x.id} className="size-5 shrink-0" />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {x.image_url ? <img src={x.image_url} alt="" className="size-12 shrink-0 rounded object-cover" /> : null}
                    <span className="min-w-0 flex-1">
                      <span dir="auto" className="block text-base font-medium text-ink">{x.description}{(x.quantity ?? 1) > 1 ? ` ×${x.quantity}` : ''}</span>
                      <span className="block text-sm text-muted"><bdi>{x.projectName}</bdi>{x.apartmentLabel ? <>, <bdi>{x.apartmentLabel}</bdi></> : null}{cond ? ` · ${CONDITION_LABEL_HE[cond]}` : ''}{x.collected_at ? ` · נאסף ${formatDayTime(x.collected_at)}` : ''}</span>
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
          <div className="grid gap-3 rounded-lg border border-line bg-sunken p-4 sm:grid-cols-3">
            <FieldHe label="לאן מכניסים">
              <select name="locationId" defaultValue="" className={fieldCls}>
                <option value="">בלי מיקום</option>
                {locationOptions(ops.data.locations).map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
            </FieldHe>
            <FieldHe label="מצב" hint="ריק = כמו שהצוות רשם">
              <select name="condition" defaultValue="" className={fieldCls}>
                <option value="">כמו שנרשם בשטח</option>
                {(['as_new', 'good', 'needs_repair', 'scrap_only'] as const).map((c) => <option key={c} value={c}>{CONDITION_LABEL_HE[c]}</option>)}
              </select>
            </FieldHe>
            <FieldHe label="מחיר מבוקש (₪, לא חובה)" hint="אותו מחיר לכל מה שסומן"><input name="price" inputMode="decimal" dir="ltr" className={fieldCls} /></FieldHe>
          </div>
        </HeForm>
      )}
    </PortalPage>
  )
}
