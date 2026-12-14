import Link from 'next/link'
import { Plus, Search } from 'lucide-react'
import { getWebsiteProductMeta, listWebsiteProducts } from '@/lib/integrations/website/manage'
import { requireWebsiteOwner } from '@/lib/portal/website-owner'
import { PortalPage, Notice, sourceProblemHe, card, fieldCls, pillPrimary, pillQuiet } from '@/components/portal/page-shell'
import { CategoryAndStockSettings } from './categories'
import { FieldHe, HeForm } from '@/components/portal/he-form'
import { updateProductHe } from '../manage-actions'

export const dynamic = 'force-dynamic'

const ils = (v: number | null) => (v == null ? '—' : `₪${v.toLocaleString('he-IL', { maximumFractionDigits: 2 })}`)

/**
 * מוצרים בחנות באתר (the website manager's products tab), in Hebrew: price,
 * the crossed-out price before a discount, and "מומלץ" on the home page,
 * through the console's own action (conditional on the product as loaded).
 * Stock is deliberately not here: it follows the inventory and the shop
 * counter, and a hand change on the website opens a mismatch task.
 */
export default async function PortalProductsPage({ searchParams }: { searchParams?: { q?: string; deleted?: string } }) {
  await requireWebsiteOwner()
  const q = (searchParams?.q ?? '').trim().slice(0, 80)
  const [r, meta] = await Promise.all([listWebsiteProducts(q), getWebsiteProductMeta()])

  return (
    <PortalPage title="מוצרים בחנות באתר" back={{ href: '/portal/website', label: 'חזרה לאתר JAS' }} intro="שינוי מהיר של מחיר ומומלץ, או עריכה מלאה של מוצר. הכמות במלאי מתעדכנת לבד מהמלאי ומהקופה."
      actions={<Link href="/portal/website/products/new" className={pillPrimary}><Plus aria-hidden className="size-4" /> מוצר חדש</Link>}
    >
      {searchParams?.deleted ? <Notice tone="info">המוצר נמחק מהחנות.</Notice> : null}
      <form role="search" className="flex gap-2">
        <label htmlFor="q" className="sr-only">חיפוש מוצר</label>
        <input id="q" name="q" defaultValue={q} placeholder="חיפוש לפי שם" className={fieldCls} />
        <button className={pillQuiet} aria-label="חיפוש"><Search aria-hidden className="size-4" /></button>
      </form>
      {r.state !== 'ok' ? (
        <Notice>{sourceProblemHe(r.state, 'המוצרים מהאתר')}</Notice>
      ) : !r.data.length ? (
        <p className="text-base text-muted">{q ? 'לא נמצאו מוצרים בשם הזה.' : 'אין מוצרים בחנות באתר.'}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {r.data.map((p) => {
            const out = p.in_stock === false || (p.quantity ?? 1) <= 0
            return (
              <li key={p.id} className={card}>
                <div className="flex gap-3">
                  {p.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.image_url} alt="" className="size-16 shrink-0 rounded-md border border-line object-cover" loading="lazy" />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <p dir="auto" className="text-base font-bold text-ink">{p.name_he}</p>
                    <p className="mt-0.5 text-sm text-muted">
                      <span dir="ltr">{ils(p.price)}</span>
                      {p.original_price ? <> · לפני הנחה <s dir="ltr">{ils(p.original_price)}</s></> : null}
                      {' · '}{out ? <span className="text-warn">אזל</span> : `במלאי: ${p.quantity ?? 1}`}
                      {p.featured ? ' · מומלץ' : ''}
                      {p.published === false ? ' · מוסתר מהחנות' : ''}
                    </p>
                  </div>
                </div>
                <details className="mt-2">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-forest">שינוי מחיר או מומלץ</summary>
                  <HeForm
                    action={updateProductHe}
                    hidden={{ id: p.id, slug: p.slug, expectUpdatedAt: p.updated_at, was_price: p.price ?? '', was_original_price: p.original_price ?? '', was_quantity: p.quantity ?? '', was_featured: String(p.featured) }}
                    label="שמירה באתר"
                    confirm={`לשנות את "${p.name_he}" בחנות באתר?`}
                    className="mt-2"
                  >
                    <p className="text-sm text-muted">שדה ריק נשאר כמו שהוא.</p>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <FieldHe label="מחיר ₪"><input name="price" inputMode="decimal" dir="ltr" placeholder={p.price?.toString() ?? ''} className={fieldCls} /></FieldHe>
                      <FieldHe label="מחיר לפני הנחה ₪"><input name="original_price" inputMode="decimal" dir="ltr" placeholder={p.original_price?.toString() ?? 'אין'} className={fieldCls} /></FieldHe>
                      <FieldHe label="מומלץ בדף הבית">
                        <select name="featured" defaultValue="keep" className={fieldCls}>
                          <option value="keep">בלי שינוי ({p.featured ? 'כן' : 'לא'})</option>
                          <option value="yes">כן</option>
                          <option value="no">לא</option>
                        </select>
                      </FieldHe>
                    </div>
                    {p.original_price != null ? (
                      <label className="flex min-h-11 items-center gap-2 text-sm text-ink"><input type="checkbox" name="clearOriginal" className="size-5" /> להוריד את המחיר לפני ההנחה</label>
                    ) : null}
                  </HeForm>
                </details>
                <Link href={`/portal/website/products/${p.id}`} className="inline-flex min-h-11 items-center text-sm font-medium text-forest underline-offset-4 hover:underline">עריכה מלאה: תמונות, תיאור, קטגוריה</Link>
              </li>
            )
          })}
        </ul>
      )}
      <details className={card}>
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-base font-bold text-ink">קטגוריות ומלאי נמוך</summary>
        <div className="mt-2">{meta.state === 'ok' ? <CategoryAndStockSettings threshold={meta.data.lowStockThreshold} /> : <Notice>{sourceProblemHe(meta.state, 'הקטגוריות מהאתר')}</Notice>}</div>
      </details>
    </PortalPage>
  )
}
