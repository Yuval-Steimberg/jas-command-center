import Link from 'next/link'
import { ExternalLink, Plus } from 'lucide-react'
import { getSession, requirePageAccess } from '@/lib/auth/session'
import { can } from '@/lib/auth/rbac'
import { getFurnitureProjects } from '@/lib/integrations/furniture/adapter'
import { env } from '@/lib/env'
import { formatCount } from '@/lib/format'
import { cn } from '@/lib/cn'
import { Notice, PortalPage, card, pillPrimary, pillQuiet, sourceProblemHe } from '@/components/portal/page-shell'

export const dynamic = 'force-dynamic'

function Bar({ label, value, total }: { label: string; value: number; total: number }) {
  const pct = total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0
  return (
    <div>
      <div className="flex justify-between text-sm text-muted"><span>{label}</span><span>{formatCount(value)} מתוך {formatCount(total)}</span></div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-sage-deep" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

/**
 * פרויקטים והתקדמות, in Hebrew, inside the portal (owner, 2026-12-13). The
 * same read as the console's /furniture (the field app's own summary view);
 * the work itself happens in the field app, one tap away per project.
 */
export default async function PortalProjectsPage({ searchParams }: { searchParams?: { archived?: string } }) {
  await requirePageAccess('furniture:read')
  const s = (await getSession())!
  const write = can(s.user.role, 'furniture:write', s.overrides)
  const all = searchParams?.archived === '1'
  const r = await getFurnitureProjects()
  const app = env().furniture.appUrl?.replace(/\/+$/, '')

  return (
    <PortalPage
      title="פרויקטים והתקדמות"
      intro="כל פרויקט פינוי: כמה דירות הסתיימו וכמה פריטים כבר נאספו. העבודה עצמה (צילום, מיון ואיסוף) נעשית באפליקציית המיפוי."
      actions={write ? <Link href="/portal/projects/new" className={pillPrimary}><Plus aria-hidden className="size-4" />פרויקט חדש</Link> : undefined}
    >
      {r.state !== 'ok' ? <Notice>{sourceProblemHe(r.state, 'אפליקציית המיפוי')}</Notice> : (() => {
        const rows = r.data.filter((p) => all || !p.archived)
        return (
          <>
            {!rows.length ? <p className="text-base text-muted">{all ? 'אין עדיין פרויקטים.' : 'אין פרויקטים פעילים.'}</p> : (
              <ul className="flex flex-col gap-3">
                {rows.map((p) => (
                  <li key={p.id} className={card}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 dir="auto" className={cn('text-lg font-bold text-ink', p.archived && 'text-muted')}>{p.name}</h2>
                        <p className="text-sm text-muted">
                          {[p.city, p.developer_name].filter(Boolean).map((t, i) => <span key={i}>{i ? ' · ' : ''}<bdi>{t}</bdi></span>)}
                          {p.archived ? ' · בארכיון' : ''}
                        </p>
                      </div>
                      {app ? (
                        <a href={`${app}/projects/${p.id}`} target="_blank" rel="noreferrer" className={pillQuiet}>
                          פתיחה באפליקציה
                          <ExternalLink aria-label="נפתח בלשונית חדשה" className="size-4" />
                        </a>
                      ) : null}
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <Bar label="דירות שהסתיימו" value={p.apartmentsCompleted} total={p.apartments} />
                      <Bar label="פריטים שנאספו" value={p.itemsCollected} total={p.itemsToCollect} />
                    </div>
                    <p className="mt-2 text-sm text-muted">{formatCount(p.items)} פריטים תועדו בפרויקט.</p>
                  </li>
                ))}
              </ul>
            )}
            <Link href={all ? '/portal/projects' : '/portal/projects?archived=1'} className="text-sm text-muted underline underline-offset-2">
              {all ? 'הסתרת פרויקטים בארכיון' : 'הצגה גם של פרויקטים בארכיון'}
            </Link>
          </>
        )
      })()}
    </PortalPage>
  )
}
