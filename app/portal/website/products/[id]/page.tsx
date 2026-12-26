import { notFound } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import { getWebsiteProduct, getWebsiteProductMeta } from '@/lib/integrations/website/manage'
import { requireWebsiteOwner } from '@/lib/portal/website-owner'
import { appUrls } from '@/lib/portal/service'
import { PortalPage, Notice, sourceProblemHe, card, pillQuiet } from '@/components/portal/page-shell'
import { DeleteProductHe, ProductFormHe } from '@/components/portal/website-forms'
import Link from 'next/link'
import { ActionForm } from '@/app/(app)/inventory/forms'
import { websiteShownHeAction } from '@/app/(app)/inventory/actions'
import { getOpsStore } from '@/lib/ops'

export const dynamic = 'force-dynamic'

const str = (v: string | number | null | undefined) => (v == null ? '' : String(v))

export default async function PortalProductPage({ params, searchParams }: { params: { id: string }; searchParams?: { created?: string } }) {
  await requireWebsiteOwner()
  const id = Number(params.id)
  if (!Number.isInteger(id) || id <= 0) notFound()
  const [r, meta, linked] = await Promise.all([
    getWebsiteProduct(id),
    getWebsiteProductMeta(),
    getOpsStore().listItems({ websiteProductIds: [id], limit: 1 }).then((x) => x[0] ?? null, () => null),
  ])
  if (r.state === 'ok' && !r.data) notFound()
  const p = r.state === 'ok' ? r.data! : null
  const site = appUrls().website
  const shown = p ? p.published !== false : false
  return (
    <PortalPage
      title={p?.name_he ?? 'מוצר'}
      back={{ href: '/portal/website/products', label: 'חזרה למוצרים' }}
      intro={p ? (shown ? 'מוצג בחנות באתר.' : 'טיוטה, לא מוצג בחנות.') : undefined}
      actions={p && shown && site ? <a href={`${site}/product/${p.slug}`} target="_blank" rel="noreferrer" className={pillQuiet}>לראות באתר <ExternalLink aria-hidden className="size-4" /></a> : undefined}
    >
      {searchParams?.created ? <Notice tone="info">המוצר נוצר. תוך שעה הוא יופיע גם במלאי.</Notice> : null}
      {r.state !== 'ok' ? (
        <Notice>{sourceProblemHe(r.state, 'המוצר מהאתר')}</Notice>
      ) : meta.state !== 'ok' ? (
        <Notice>{sourceProblemHe(meta.state, 'הקטגוריות מהאתר')}</Notice>
      ) : p ? (
        <>
          <div className={card}>
            <h2 className="text-base font-bold text-ink">הצגה באתר ומכירה</h2>
            {linked ? (
              <div className="mt-2 flex flex-col gap-2">
                <p dir="auto" className="text-sm text-muted">הפריט במלאי: <span dir="ltr" className="font-mono">{linked.sku}</span>. {shown ? 'מוצג עכשיו בחנות באתר. הסתרה לא מוחקת את המוצר ולא משנה את המלאי.' : 'לא מוצג בחנות באתר.'}</p>
                {(linked.status === 'listed' || linked.status === 'reserved') && p.published !== undefined ? (
                  <ActionForm action={websiteShownHeAction} hidden={{ id: linked.id, show: String(!shown) }} label={shown ? 'הסתרה מהאתר' : 'הצגה באתר'} busy="שומר…" confirm={shown ? 'להסתיר את המוצר מהחנות באתר? הוא נשאר במלאי ואפשר להחזיר אותו.' : 'להציג את המוצר בחנות באתר?'} />
                ) : null}
                <Link href={`/shop/items/${linked.id}`} className={`${pillQuiet} self-start`}>נמכר מחוץ למערכת? סימון נמכר בדף הפריט</Link>
              </div>
            ) : (
              <p className="mt-2 text-sm text-muted">המוצר נוצר באתר ועוד לא נקלט במלאי (זה קורה תוך שעה). בינתיים, להסתרה: מורידים את הסימון ״מוצג בחנות״ בסוף הטופס ושומרים.</p>
            )}
          </div>
          <div className={card}>
            <ProductFormHe
              categories={meta.data.categories}
              p={{
                id: p.id, updatedAt: p.updated_at, name_he: p.name_he, name_en: str(p.name_en), slug: p.slug, description_he: str(p.description_he),
                description_en: str(p.description_en), story_he: str(p.story_he), story_en: str(p.story_en), price: str(p.price), original_price: str(p.original_price),
                category_id: str(p.category_id), condition: str(p.condition), style: str(p.style), dimensions: str(p.dimensions), material: str(p.material),
                origin: str(p.origin), image_url: str(p.image_url), images: p.images ?? [], featured: !!p.featured, quantity: str(p.quantity ?? 0), tags: p.tags ?? [],
                published: p.published === undefined ? null : p.published !== false,
              }}
            />
          </div>
          <details className={card}>
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-base font-bold text-ink">מחיקת המוצר</summary>
            <p className="mt-2 text-sm text-muted">מוצר שנמכר כבר באתר אי אפשר למחוק, כי הזמנות מצביעות עליו. במקום זה מורידים את הסימון מוצג בחנות.</p>
            <div className="mt-2"><DeleteProductHe id={p.id} updatedAt={p.updated_at} slug={p.slug} name={p.name_he} /></div>
          </details>
        </>
      ) : null}
    </PortalPage>
  )
}
