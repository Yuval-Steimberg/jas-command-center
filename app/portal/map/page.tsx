import Link from 'next/link'
import { ExternalLink, Plus } from 'lucide-react'
import { getSession, requirePageAccess } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { getMapData } from '@/lib/integrations/map/adapter'
import { listPlacePullRequests, type MapPullRequest } from '@/lib/integrations/map/github'
import { env } from '@/lib/env'
import { formatDayTime } from '@/lib/format'
import { Notice, PortalPage, card, pillPrimary, pillQuiet, sourceProblemHe } from '@/components/portal/page-shell'
import { PlaceFormHe, RemovePlaceFormHe } from './forms'

export const dynamic = 'force-dynamic'

/**
 * עריכת מקומות במפה, in Hebrew, inside the portal (owner, 2026-12-13). Same
 * read and the same writes as the console's /map: every change is a pull
 * request on the map's repository, and the public map changes only once it
 * is approved there.
 */
export default async function PortalMapPage({ searchParams }: { searchParams?: { edit?: string } }) {
  await requirePageAccess('map:read')
  const s = (await getSession())!
  const write = can(s.user.role, 'map:write', s.overrides)
  const r = await getMapData()
  const site = env().map.siteUrl
  const token = Boolean(env().map.githubToken)
  const pending: MapPullRequest[] | null = write && token ? await listPlacePullRequests().catch(() => null) : []
  const editId = searchParams?.edit === 'new' ? 'new' : Number(searchParams?.edit)
  const editing = r.state === 'ok' && typeof editId === 'number' ? r.data.places.find((p) => p.id === editId) : undefined
  const catOf = (k: string) => (r.state === 'ok' ? r.data.categories.find((c) => c.key === k)?.label ?? k : k)

  return (
    <PortalPage
      title="המקומות במפה"
      intro="המפה השכונתית שהציבור רואה: המקומות סביב החנות. שינוי שנשלח מכאן עולה למפה אחרי שמאשרים אותו."
      actions={<>
        {write && token && r.state === 'ok' ? <Link href="/portal/map?edit=new#edit" className={pillPrimary}><Plus aria-hidden className="size-4" />מקום חדש</Link> : null}
        <a href={site} target="_blank" rel="noreferrer" className={pillQuiet}>פתיחת המפה<ExternalLink aria-label="נפתח בלשונית חדשה" className="size-4" /></a>
      </>}
    >
      {r.state !== 'ok' ? <Notice>{sourceProblemHe(r.state, 'המפה')}</Notice> : (
        <>
          {write && !token ? <Notice tone="info">החיבור למאגר של המפה לא מוגדר, ולכן אפשר רק לצפות. פנו למי שמתחזק את המערכות.</Notice> : null}
          {write && token && (editing || editId === 'new') ? (
            <section id="edit" className={`${card} scroll-mt-20`}>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-ink">{editing ? <>שינוי: <bdi>{editing.name}</bdi></> : 'מקום חדש'}</h2>
                <Link href="/portal/map" className="text-sm text-muted underline underline-offset-2">סגירה</Link>
              </div>
              {editing ? (
                <div className="flex flex-col gap-4">
                  <PlaceFormHe key={editing.id} place={editing} categories={r.data.categories} />
                  {editing.cat !== 'anchor' ? <RemovePlaceFormHe key={`rm-${editing.id}`} place={editing} /> : null}
                </div>
              ) : <PlaceFormHe categories={r.data.categories} />}
            </section>
          ) : null}
          {pending === null ? <Notice>לא הצלחנו לבדוק אילו שינויים מחכים לאישור.</Notice> : pending.length ? (
            <section className={card}>
              <h2 className="text-lg font-bold text-ink">מחכים לאישור</h2>
              <ul className="mt-2 divide-y divide-line">
                {pending.map((p) => <li key={p.number} className="flex flex-wrap justify-between gap-2 py-2 text-base"><span dir="auto">{p.title}</span><span className="text-sm text-muted">{formatDayTime(p.createdAt)}</span></li>)}
              </ul>
            </section>
          ) : null}
          <ul className="flex flex-col divide-y divide-line rounded-lg border border-line bg-surface">
            {r.data.places.map((p) => (
              <li key={p.id} className="flex min-h-16 flex-wrap items-center gap-3 px-4 py-2">
                <span className="min-w-0 flex-1">
                  <span dir="auto" className="block text-base font-bold text-ink">{p.name}</span>
                  <span className="block text-sm text-muted"><bdi>{catOf(p.cat)}</bdi>{p.sub ? <> · <bdi>{p.sub}</bdi></> : null}{p.hours ? <> · <bdi>{p.hours}</bdi></> : null}</span>
                </span>
                {write && token ? <Link href={`/portal/map?edit=${p.id}#edit`} className={pillQuiet}>{p.cat === 'anchor' ? 'שינוי' : 'שינוי או הסרה'}</Link> : null}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">{r.data.places.length} מקומות במפה.</p>
        </>
      )}
    </PortalPage>
  )
}
