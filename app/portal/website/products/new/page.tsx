import { getWebsiteProductMeta } from '@/lib/integrations/website/manage'
import { requireWebsiteOwner } from '@/lib/portal/website-owner'
import { PortalPage, Notice, sourceProblemHe, card } from '@/components/portal/page-shell'
import { ProductFormHe } from '@/components/portal/website-forms'
import { CategoryAndStockSettings } from '../categories'

export const dynamic = 'force-dynamic'

/**
 * מוצר חדש בחנות באתר. Saved straight to the website's shop with the website
 * form's rules; the hourly sync then adopts it into the inventory, as it does
 * for products made in the website's own studio.
 */
export default async function PortalNewProductPage() {
  await requireWebsiteOwner()
  const meta = await getWebsiteProductMeta()
  return (
    <PortalPage title="מוצר חדש בחנות" back={{ href: '/portal/website/products', label: 'חזרה למוצרים' }} intro="נשמר ישר בחנות באתר, ותוך שעה מופיע גם במלאי. בלי הסימון מוצג בחנות הוא נשאר טיוטה.">
      {meta.state !== 'ok' ? (
        <Notice>{sourceProblemHe(meta.state, 'הקטגוריות מהאתר')}</Notice>
      ) : (
        <>
          <div className={card}>
            <ProductFormHe
              categories={meta.data.categories}
              p={{
                name_he: '', name_en: '', slug: '', description_he: '', description_en: '', story_he: '', story_en: '', price: '', original_price: '', category_id: '',
                condition: 'good', style: '', dimensions: '', material: '', origin: '', image_url: '', images: [], featured: false, quantity: '1', tags: [], published: true,
              }}
            />
          </div>
          <details className={card}>
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-base font-bold text-ink">קטגוריות ומלאי נמוך</summary>
            <div className="mt-2"><CategoryAndStockSettings threshold={meta.data.lowStockThreshold} /></div>
          </details>
        </>
      )}
    </PortalPage>
  )
}
