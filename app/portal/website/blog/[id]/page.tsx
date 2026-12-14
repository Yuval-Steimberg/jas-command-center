import { notFound } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import { getWebsitePost } from '@/lib/integrations/website/manage'
import { requireWebsiteOwner } from '@/lib/portal/website-owner'
import { appUrls } from '@/lib/portal/service'
import { PortalPage, Notice, sourceProblemHe, card, pillQuiet } from '@/components/portal/page-shell'
import { BlogFormHe, DeleteBlogHe } from '@/components/portal/website-forms'

export const dynamic = 'force-dynamic'

export default async function PortalBlogPostPage({ params, searchParams }: { params: { id: string }; searchParams?: { created?: string } }) {
  await requireWebsiteOwner()
  const id = Number(params.id)
  if (!Number.isInteger(id) || id <= 0) notFound()
  const r = await getWebsitePost(id)
  if (r.state === 'ok' && !r.data) notFound()
  const p = r.state === 'ok' ? r.data! : null
  const site = appUrls().website
  return (
    <PortalPage
      title={p?.title_he ?? 'כתבה'}
      back={{ href: '/portal/website/blog', label: 'חזרה לבלוג' }}
      intro={p ? (p.published ? 'מפורסמת בבלוג באתר.' : 'טיוטה, לא מופיעה באתר.') : undefined}
      actions={p?.published && site ? <a href={`${site}/blog/${p.slug}`} target="_blank" rel="noreferrer" className={pillQuiet}>לראות באתר <ExternalLink aria-hidden className="size-4" /></a> : undefined}
    >
      {searchParams?.created ? <Notice tone="info">הכתבה נוצרה.</Notice> : null}
      {r.state !== 'ok' ? (
        <Notice>{sourceProblemHe(r.state, 'הכתבה מהאתר')}</Notice>
      ) : p ? (
        <>
          <div className={card}>
            <BlogFormHe
              p={{
                id: p.id, updatedAt: p.updated_at, title_he: p.title_he, title_en: p.title_en ?? '', slug: p.slug, excerpt_he: p.excerpt_he ?? '',
                content_he: p.content_he ?? '', cover_image: p.cover_image ?? '', images: p.images ?? [], category: p.category ?? '', tags: p.tags ?? [],
                author: p.author ?? '', published: p.published, featured: p.featured,
              }}
            />
          </div>
          <details className={card}>
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-base font-bold text-ink">מחיקת הכתבה</summary>
            <div className="mt-2"><DeleteBlogHe id={p.id} updatedAt={p.updated_at} slug={p.slug} title={p.title_he} /></div>
          </details>
        </>
      ) : null}
    </PortalPage>
  )
}
