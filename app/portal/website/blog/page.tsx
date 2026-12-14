import Link from 'next/link'
import { ArrowLeft, Plus } from 'lucide-react'
import { listWebsitePosts } from '@/lib/integrations/website/manage'
import { requireWebsiteOwner } from '@/lib/portal/website-owner'
import { formatDay } from '@/lib/format'
import { cn } from '@/lib/cn'
import { PortalPage, Notice, sourceProblemHe, card, pillPrimary } from '@/components/portal/page-shell'

export const dynamic = 'force-dynamic'

/**
 * הבלוג באתר (the website manager's בלוג tab), in Hebrew. Lists the posts kept
 * in the website's database; guides that ship with the site's code are not
 * here (a post with the same address replaces one).
 */
export default async function PortalBlogPage({ searchParams }: { searchParams?: { deleted?: string } }) {
  await requireWebsiteOwner()
  const r = await listWebsitePosts()
  return (
    <PortalPage
      title="הבלוג באתר"
      back={{ href: '/portal/website', label: 'חזרה לאתר JAS' }}
      intro="כתבות שנכתבו מכאן או מניהול האתר. טיוטה לא מופיעה באתר."
      actions={<Link href="/portal/website/blog/new" className={pillPrimary}><Plus aria-hidden className="size-4" /> כתבה חדשה</Link>}
    >
      {searchParams?.deleted ? <Notice tone="info">הכתבה נמחקה.</Notice> : null}
      {r.state !== 'ok' ? (
        <Notice>{sourceProblemHe(r.state, 'הבלוג מהאתר')}</Notice>
      ) : !r.data.length ? (
        <p className="text-base text-muted">אין עדיין כתבות.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {r.data.map((p) => (
            <li key={p.id}>
              <Link href={`/portal/website/blog/${p.id}`} className={cn(card, 'flex min-h-14 items-center gap-3 hover:bg-sunken')}>
                <span className="min-w-0 flex-1">
                  <span dir="auto" className="block text-base font-bold text-ink">{p.title_he}</span>
                  <span className="block text-sm text-muted">
                    {p.published ? 'מפורסמת' : 'טיוטה'}{p.featured ? ' · מומלצת' : ''} · {formatDay(p.published_at ?? p.created_at)}
                  </span>
                </span>
                <ArrowLeft aria-hidden className="size-5 shrink-0 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PortalPage>
  )
}
