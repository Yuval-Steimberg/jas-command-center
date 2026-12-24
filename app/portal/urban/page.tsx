import Link from 'next/link'
import { AlertTriangle, CalendarClock, ExternalLink, Plus, RefreshCw } from 'lucide-react'
import { getSession, requirePageAccess } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { getUrbanSheet } from '@/lib/integrations/urban/sheet'
import { formatCount } from '@/lib/format'
import { cn } from '@/lib/cn'
import { israelDate } from '@/lib/time'
import {
  HORIZONS,
  annualPlan,
  byDeveloper,
  filterOptions,
  formatPlanDate,
  isClosed,
  matchesFilter,
  monthLabel,
  nearTerm,
  onlyProjects,
  sortByLetter,
  upcomingTasks,
  visibleProject,
  type Horizon,
  type UrbanFilter,
  type UrbanProject,
} from '@/lib/urban/model'
import { Notice, PortalPage, Stat, card, fieldCls, pillPrimary, pillQuiet, sourceProblemHe } from '@/components/portal/page-shell'
import { refreshUrban } from './actions'

export const dynamic = 'force-dynamic'

const VIEWS = [
  { id: 'plan', label: 'תוכנית שנתית' },
  { id: 'near', label: 'טווח קרוב' },
  { id: 'tasks', label: 'משימות קרובות' },
  { id: 'projects', label: 'כל הפרויקטים' },
  { id: 'developers', label: 'כל היזמים' },
] as const
type View = (typeof VIEWS)[number]['id']

type Search = { view?: string; developer?: string; city?: string; status?: string; month?: string; h?: string; past?: string }

function href(base: Search, patch: Partial<Search>): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) q.set(k, v)
  const s = q.toString()
  return `/portal/urban${s ? `?${s}` : ''}`
}

function DateText({ d, note }: { d: UrbanProject['letterDate']; note: string | null }) {
  if (!d) return <span className="text-muted">{note ? <bdi>{note}</bdi> : 'טרם נקבע'}</span>
  return (
    <span>
      <bdi>{formatPlanDate(d)}</bdi>
      {d.precision !== 'day' && d.precision !== 'month' ? <span className="text-muted"> · משוער</span> : null}
    </span>
  )
}

function apartmentsText(p: UrbanProject): string {
  if (p.apartments) return p.apartments
  if (p.apartmentsTotal) return `${p.apartmentsTotal} (סה״כ, לא לפי חוזה)`
  return '—'
}

/** One project, readable on a phone: what it is, who, where, how many, and the two dates. */
function ProjectCard({ p, internal }: { p: UrbanProject; internal: boolean }) {
  return (
    <li className={cn(card, isClosed(p.status) && 'opacity-80')}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 dir="auto" className="text-lg font-bold text-ink"><bdi>{p.label}</bdi></h3>
          <p className="text-sm text-muted">
            <bdi>{p.developer || 'ללא יזם'}</bdi>
            {p.city ? <> · <bdi>{p.city}</bdi></> : null}
          </p>
        </div>
        {p.status ? <span dir="auto" className="rounded-full bg-sunken px-3 py-1 text-sm text-ink">{p.status}</span> : null}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
        <div><dt className="text-muted">מכתב פינוי</dt><dd className="font-bold text-ink"><DateText d={p.letterDate} note={p.letterNote} /></dd></div>
        <div><dt className="text-muted">פינוי הדירות</dt><dd className="text-ink"><DateText d={p.evacuationDate} note={p.evacuationNote} /></dd></div>
        <div><dt className="text-muted">דירות בפועל</dt><dd dir="auto" className="text-ink">{apartmentsText(p)}</dd></div>
        {p.greenConsultant ? <div><dt className="text-muted">ייעוץ בנייה ירוקה</dt><dd dir="auto" className="text-ink">{p.greenConsultant}</dd></div> : null}
        {p.standardsInstitute ? <div><dt className="text-muted">מכון התקנים / התעדה</dt><dd dir="auto" className="text-ink">{p.standardsInstitute}</dd></div> : null}
      </dl>
      {internal && p.internal.length ? (
        <details className="mt-3 rounded-md bg-sunken px-3 py-2 text-sm">
          <summary className="min-h-11 cursor-pointer py-2.5 font-medium text-ink">מידע פנימי (שורה {p.row} בגיליון)</summary>
          <dl className="flex flex-col gap-2 pb-2">
            {p.internal.map((e) => (
              <div key={e.header}><dt className="text-muted">{e.header}</dt><dd dir="auto" className="whitespace-pre-line text-ink">{e.value}</dd></div>
            ))}
          </dl>
        </details>
      ) : null}
    </li>
  )
}

function ProjectList({ projects, internal, empty }: { projects: UrbanProject[]; internal: boolean; empty: string }) {
  if (!projects.length) return <p className="text-base text-muted">{empty}</p>
  return <ul className="flex flex-col gap-3">{projects.map((p) => <ProjectCard key={p.row} p={p} internal={internal} />)}</ul>
}

/**
 * פרויקטי התחדשות עירונית (owner's spec, 2026-12-24): the owner's Google
 * Sheet turned into a work plan. Five views over ONE read of the sheet, with
 * the same filters on all of them. Nothing is typed twice: the sheet is the
 * source, "הוספה" appends a row to it. Internal columns (price, income,
 * payment, responsibility, notes) reach the page only with `urban:internal`.
 */
export default async function UrbanRenewalPage({ searchParams = {} }: { searchParams?: Search }) {
  await requirePageAccess('urban:read')
  const s = (await getSession())!
  const internal = can(s.user.role, 'urban:internal', s.overrides)
  const write = can(s.user.role, 'urban:write', s.overrides)
  const view: View = (VIEWS.find((v) => v.id === searchParams.view)?.id ?? 'plan') as View
  const horizon: Horizon = (HORIZONS as readonly number[]).includes(Number(searchParams.h)) ? (Number(searchParams.h) as Horizon) : 1
  const filter: UrbanFilter = { developer: searchParams.developer, city: searchParams.city, status: searchParams.status, month: searchParams.month }
  const filtered = !!(filter.developer || filter.city || filter.status || filter.month)
  const today = israelDate()
  const r = await getUrbanSheet()

  return (
    <PortalPage
      wide={view === 'projects'}
      title="התחדשות עירונית"
      intro="פרויקטי פינוי־בינוי שבהם אנחנו מקדמים פירוק סלקטיבי, מתוך גיליון הפרויקטים (לשונית ״לפי מועד מכתב פינוי״). כדי להיערך מראש למכתבי הפינוי, למיפוי הדירות ולפירוק."
      actions={write ? <Link href="/portal/urban/new" className={pillPrimary}><Plus aria-hidden className="size-4" />הוספת פרויקט או יזם</Link> : undefined}
    >
      {r.state !== 'ok' ? (
        <Notice>{r.state === 'not_configured' ? sourceProblemHe(r.state, 'גיליון הפרויקטים') : `לא הצלחנו לקרוא את גיליון הפרויקטים עכשיו. ${internal ? r.error : 'נסו לרענן בעוד רגע.'}`}</Notice>
      ) : (() => {
        const all = r.data.projects.map((p) => visibleProject(p, internal))
        const rows = all.filter((p) => matchesFilter(p, filter))
        const projects = onlyProjects(rows)
        const opts = filterOptions(all)
        const withDate = projects.filter((p) => p.letterDate)
        const near1 = nearTerm(rows, 1, today)
        const tasks = upcomingTasks(rows, today)
        const taskCount = tasks.reduce((n, g) => n + g.tasks.length, 0)
        const base: Search = { ...searchParams, view: view === 'plan' ? undefined : view }
        return (
          <>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="פרויקטים" value={formatCount(projects.length)} sub={`${formatCount(byDeveloper(rows).length)} יזמים`} />
              <Stat label="מכתב פינוי ידוע" value={formatCount(withDate.length)} sub={`${formatCount(projects.length - withDate.length)} עוד לא ידוע`} />
              <Stat label="מכתבים בחודש הקרוב" value={formatCount(near1.length)} />
              <Stat label="משימות לחודש הקרוב" value={formatCount(taskCount)} tone={taskCount ? 'warn' : undefined} />
            </ul>

            <nav aria-label="תצוגות" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {VIEWS.map((v) => (
                <Link key={v.id} href={href(base, { view: v.id === 'plan' ? undefined : v.id })} aria-current={v.id === view ? 'page' : undefined}
                  className={cn('inline-flex h-11 shrink-0 items-center rounded-full px-4 text-sm font-bold', v.id === view ? 'bg-sage-deep text-cream' : 'border border-line bg-surface text-ink hover:bg-sunken')}>
                  {v.label}
                </Link>
              ))}
            </nav>

            <details className={card} open={filtered}>
              <summary className="min-h-11 cursor-pointer py-2.5 text-base font-bold text-ink">סינון{filtered ? ' (פעיל)' : ''}</summary>
              <form method="get" action="/portal/urban" className="mt-3 grid gap-3 sm:grid-cols-2">
                {view !== 'plan' ? <input type="hidden" name="view" value={view} /> : null}
                {view === 'near' ? <input type="hidden" name="h" value={horizon} /> : null}
                <label className="flex flex-col gap-1 text-sm font-medium text-ink">יזם
                  <select name="developer" defaultValue={filter.developer ?? ''} className={fieldCls}><option value="">כל היזמים</option>{opts.developers.map((d) => <option key={d} value={d}>{d}</option>)}</select>
                </label>
                <label className="flex flex-col gap-1 text-sm font-medium text-ink">עיר
                  <select name="city" defaultValue={filter.city ?? ''} className={fieldCls}><option value="">כל הערים</option>{opts.cities.map((c) => <option key={c} value={c}>{c}</option>)}</select>
                </label>
                <label className="flex flex-col gap-1 text-sm font-medium text-ink">סטטוס
                  <select name="status" defaultValue={filter.status ?? ''} className={fieldCls}><option value="">כל הסטטוסים</option>{opts.statuses.map((st) => <option key={st} value={st}>{st}</option>)}</select>
                </label>
                <label className="flex flex-col gap-1 text-sm font-medium text-ink">חודש מכתב הפינוי
                  <select name="month" defaultValue={filter.month ?? ''} className={fieldCls}>
                    <option value="">כל החודשים</option>
                    {opts.months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
                    <option value="none">טרם ידוע</option>
                  </select>
                </label>
                <div className="flex flex-wrap gap-2 sm:col-span-2">
                  <button className={pillPrimary}>הצגה</button>
                  {filtered ? <Link href={href({ view: base.view, h: searchParams.h }, {})} className={pillQuiet}>ניקוי הסינון</Link> : null}
                </div>
              </form>
            </details>

            {view === 'plan' ? (() => {
              const sections = annualPlan(rows, today)
              const past = sections.filter((x) => x.past)
              const shown = searchParams.past === '1' ? sections : sections.filter((x) => !x.past)
              return (
                <>
                  <p className="text-sm text-muted">לפי מועד מכתב הפינוי, חודש אחרי חודש. פרויקט שבגיליון כתובה לו רק שנה או רבעון מופיע אחרי החודשים שהוא יכול ליפול בהם, ומסומן ״משוער״.</p>
                  {past.length ? (
                    <Link href={href(base, { past: searchParams.past === '1' ? undefined : '1' })} className="text-sm text-muted underline underline-offset-2">
                      {searchParams.past === '1' ? 'הסתרת חודשים שעברו' : `הצגה גם של חודשים שעברו (${formatCount(past.reduce((n, x) => n + x.projects.length, 0))} פרויקטים)`}
                    </Link>
                  ) : null}
                  {!shown.length ? <p className="text-base text-muted">אין פרויקטים{filtered ? ' שמתאימים לסינון' : ''}.</p> : shown.map((sec) => (
                    <section key={sec.key} aria-labelledby={`sec-${sec.key}`} className="flex flex-col gap-3">
                      <h2 id={`sec-${sec.key}`} className={cn('sticky top-14 z-[1] -mx-1 flex items-baseline justify-between gap-2 bg-ground/95 px-1 py-2 text-xl font-extrabold', sec.key === 'none' ? 'text-muted' : 'text-ink')}>
                        <span>{sec.label}{sec.past ? <span className="text-sm font-normal text-muted"> · עבר</span> : null}</span>
                        <span className="text-sm font-normal text-muted">{formatCount(sec.projects.length)} פרויקטים · {formatCount(sec.projects.reduce((n, p) => n + (p.apartmentsCount ?? 0), 0))} דירות</span>
                      </h2>
                      <ProjectList projects={sec.projects} internal={internal} empty="" />
                    </section>
                  ))}
                </>
              )
            })() : null}

            {view === 'near' ? (() => {
              const items = nearTerm(rows, horizon, today)
              return (
                <>
                  <div role="group" aria-label="טווח" className="flex flex-wrap gap-2">
                    {HORIZONS.map((h) => (
                      <Link key={h} href={href(base, { h: h === 1 ? undefined : String(h) })} aria-current={h === horizon ? 'true' : undefined}
                        className={cn('inline-flex h-11 items-center rounded-full px-4 text-sm font-bold', h === horizon ? 'bg-forest text-cream' : 'border border-line bg-surface text-ink hover:bg-sunken')}>
                        {h === 1 ? 'החודש הקרוב' : h === 2 ? 'חודשיים' : 'שלושה חודשים'}
                      </Link>
                    ))}
                  </div>
                  <p className="text-sm text-muted">פרויקטים שמכתב הפינוי שלהם צפוי מהיום ועד {horizon === 1 ? 'חודש' : horizon === 2 ? 'חודשיים' : 'שלושה חודשים'} קדימה. מועד שכתוב בגיליון רק כחודש נחשב לכל החודש.</p>
                  <ProjectList projects={items.map((i) => i.project)} internal={internal} empty={`אין מכתבי פינוי צפויים ב${horizon === 1 ? 'חודש הקרוב' : horizon === 2 ? 'חודשיים הקרובים' : 'שלושת החודשים הקרובים'}${filtered ? ' (לפי הסינון)' : ''}.`} />
                </>
              )
            })() : null}

            {view === 'tasks' ? (
              <>
                <p className="text-sm text-muted">מה צריך טיפול בחודש הקרוב, לפי התאריכים בגיליון: מכתב פינוי החודש, פינוי דירות החודש, ומכתב שמגיע בחודש שאחריו. פרויקטים שבוצעו או שהיזם לא מעוניין לא מופיעים כאן. אלה הצעות לפי התאריכים בלבד.</p>
                {!tasks.length ? <p className="text-base text-muted">אין משימות לחודש הקרוב{filtered ? ' לפי הסינון' : ''}.</p> : (
                  <ul className="flex flex-col gap-3">
                    {tasks.map((g) => (
                      <li key={g.developer} className={card}>
                        <h2 className="text-lg font-bold text-ink"><bdi>{g.developer}</bdi></h2>
                        <ul className="mt-2 flex flex-col divide-y divide-line">
                          {g.tasks.map((t, i) => (
                            <li key={`${t.project.row}-${t.kind}-${i}`} className="flex gap-3 py-3">
                              {t.kind === 'evacuation_soon' ? <AlertTriangle aria-hidden className="mt-0.5 size-5 shrink-0 text-warn" /> : <CalendarClock aria-hidden className="mt-0.5 size-5 shrink-0 text-sage-deep" />}
                              <div className="min-w-0">
                                <p className="font-bold text-ink"><bdi>{t.project.label}</bdi>{t.project.city && !t.project.label.startsWith(t.project.city) ? <span className="font-normal text-muted"> · <bdi>{t.project.city}</bdi></span> : null}</p>
                                <p className="text-sm text-ink">{t.title}</p>
                                <p className="text-sm text-muted">{t.kind === 'evacuation_soon' ? 'פינוי הדירות' : 'מכתב פינוי'}: <bdi>{formatPlanDate(t.date)}</bdi>{t.project.status ? <> · <bdi>{t.project.status}</bdi></> : null}</p>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : null}

            {view === 'projects' ? (
              <>
                {/* Phone: cards. Wider screens: one table with every column the spec names. */}
                <div className="md:hidden"><ProjectList projects={sortByLetter(projects)} internal={internal} empty="אין פרויקטים שמתאימים לסינון." /></div>
                <div className="hidden overflow-x-auto rounded-lg border border-line bg-surface md:block">
                  {!projects.length ? <p className="p-4 text-base text-muted">אין פרויקטים שמתאימים לסינון.</p> : (
                    <table className="w-full min-w-[960px] text-sm">
                      <thead className="bg-sunken text-muted">
                        <tr>{['יזם', 'פרויקט', 'עיר', 'דירות בפועל', 'סטטוס', 'מכתב פינוי', 'פינוי הדירות', 'ייעוץ בנייה ירוקה', 'מכון התקנים'].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2 text-start font-medium">{h}</th>)}</tr>
                      </thead>
                      <tbody>
                        {sortByLetter(projects).map((p) => (
                          <tr key={p.row} className="border-t border-line align-top">
                            <td className="whitespace-nowrap px-3 py-2 font-medium text-ink"><bdi>{p.developer}</bdi></td>
                            <td className="px-3 py-2 text-ink"><bdi>{p.label}</bdi></td>
                            <td className="whitespace-nowrap px-3 py-2"><bdi>{p.city}</bdi></td>
                            <td className="px-3 py-2" dir="auto">{apartmentsText(p)}</td>
                            <td className="px-3 py-2"><bdi>{p.status}</bdi></td>
                            <td className="whitespace-nowrap px-3 py-2 font-bold"><DateText d={p.letterDate} note={p.letterNote} /></td>
                            <td className="whitespace-nowrap px-3 py-2"><DateText d={p.evacuationDate} note={p.evacuationNote} /></td>
                            <td className="px-3 py-2"><bdi>{p.greenConsultant}</bdi></td>
                            <td className="px-3 py-2"><bdi>{p.standardsInstitute}</bdi></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
                {internal ? <p className="text-sm text-muted">המידע הפנימי של כל פרויקט (מחיר, הכנסות, אחריות והערות) מופיע בכרטיס בטלפון, או בתוכנית השנתית.</p> : null}
              </>
            ) : null}

            {view === 'developers' ? (() => {
              const groups = byDeveloper(rows)
              return !groups.length ? <p className="text-base text-muted">אין יזמים שמתאימים לסינון.</p> : (
                <ul className="flex flex-col gap-4">
                  {groups.map((g) => (
                    <li key={g.developer} className="flex flex-col gap-2">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h2 className="text-xl font-extrabold text-ink"><bdi>{g.developer}</bdi></h2>
                        <span className="text-sm text-muted">{g.projects.length ? `${formatCount(g.projects.length)} פרויקטים · ${formatCount(g.apartments)} דירות` : 'אין עדיין פרויקט בגיליון'}</span>
                      </div>
                      {g.relationship.map((rel) => (
                        <div key={rel.row} className="rounded-md bg-sunken px-3 py-2 text-sm">
                          <p className="text-ink">{rel.status ? <>מצב מול היזם: <bdi className="font-bold">{rel.status}</bdi></> : 'יזם ברשימה, בלי פרויקט עדיין'}{rel.city ? <> · <bdi>{rel.city}</bdi></> : null}</p>
                          {internal && rel.internal.length ? (
                            <details className="mt-1">
                              <summary className="min-h-11 cursor-pointer py-2.5 font-medium text-ink">מידע פנימי (שורה {rel.row})</summary>
                              <dl className="flex flex-col gap-2 pb-2">{rel.internal.map((e) => <div key={e.header}><dt className="text-muted">{e.header}</dt><dd dir="auto" className="whitespace-pre-line text-ink">{e.value}</dd></div>)}</dl>
                            </details>
                          ) : null}
                        </div>
                      ))}
                      {g.projects.length ? <ProjectList projects={g.projects} internal={internal} empty="" /> : null}
                    </li>
                  ))}
                </ul>
              )
            })() : null}

            <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4 text-sm text-muted">
              <span>נקרא מהגיליון ב־{new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' }).format(new Date(r.checkedAt))}. שינוי בגיליון מופיע כאן תוך שתי דקות.</span>
              <form action={refreshUrban}><button className={pillQuiet}><RefreshCw aria-hidden className="size-4" />רענון מהגיליון</button></form>
              {internal ? <a href={r.data.url} target="_blank" rel="noreferrer" className={pillQuiet}>פתיחת הגיליון<ExternalLink aria-label="נפתח בלשונית חדשה" className="size-4" /></a> : null}
            </div>
          </>
        )
      })()}
    </PortalPage>
  )
}
