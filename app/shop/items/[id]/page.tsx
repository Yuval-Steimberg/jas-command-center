import Link from 'next/link'
import { Suspense } from 'react'
import { WantedForItem } from '@/components/shop/wanted-for-item'
import { QueueButton } from '@/components/shop/label-queue'
import { renewalLabel } from '@/lib/inventory/renewal'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { Printer, ShoppingBag, Undo2 } from 'lucide-react'
import { Thumb } from '@/components/shop/bits'
import { ItemStatusChip } from '@/components/ops/ui'
import { ItemForm } from '@/components/inventory/item-form'
import { valuesOf } from '@/components/inventory/item-values'
import { ActionForm, Field, LocationSelect } from '@/app/(app)/inventory/forms'
import { moveItemAction, refurbAction, websiteShownHeAction } from '@/app/(app)/inventory/actions'
import { markSoldOutsideAction, undoOutsideSaleAction } from '@/app/(app)/sales/actions'
import { OUTSIDE_PAYMENTS, OUTSIDE_PAYMENT_HE, isOutsideSale } from '@/lib/sales/outside'
import { getWebsiteProduct } from '@/lib/integrations/website/manage'
import { input } from '@/app/(app)/website/forms'
import { getSession } from '@/lib/auth/session'
import { can, type Permission } from '@/lib/auth/rbac'
import { getOpsStore } from '@/lib/ops'
import { loadOps } from '@/lib/ops/guard'
import { contactLabel, locationLabels, locationOptions } from '@/lib/ops/views'
import { REFURB_LEVELS, REFURB_STATUSES } from '@/lib/ops/types'
import { CONDITION_LABEL_HE, OPS, REFURB_LEVEL_LABEL_HE, REFURB_STATUS_LABEL_HE, can as allowed } from '@/lib/inventory/model'
import { getSalesStore } from '@/lib/sales/store'
import { keptQty } from '@/lib/sales/model'
import { formatAgorot } from '@/lib/money'
import { WebsitePhotoPanel } from '@/components/inventory/website-photo'
import { AnglePanel } from '@/components/inventory/angle-panel'
import { AngleStrip } from '@/components/inventory/angle-strip'
import { photoroomConfigured } from '@/lib/inventory/photoroom'

export const dynamic = 'force-dynamic'

export default async function ShopItemPage({ params, searchParams }: { params: { id: string }; searchParams?: { website?: string; new?: string } }) {
  if (!z.string().uuid().safeParse(params.id).success) notFound()
  const s = (await getSession())!
  const may = (p: Permission) => can(s.user.role, p, s.overrides)
  const res = await loadOps(async () => {
    const store = getOpsStore()
    const item = await store.getItem(params.id)
    if (!item) return null
    const [locations, contacts, lines, product] = await Promise.all([
      store.listLocations(),
      may('crm:read') ? store.listContacts({ role: 'refurbisher', limit: 200 }) : Promise.resolve([]),
      getSalesStore().linesForItems([item.id]).catch(() => []),
      item.websiteProductId != null && (may('website:read') || may('inventory:write')) ? getWebsiteProduct(item.websiteProductId) : Promise.resolve(null),
    ])
    // The sale a unit is still out on: an outside sale ("נמכר מחוץ למערכת") can be undone from here.
    const keptLine = lines.find((l) => keptQty(l) > 0)
    const keptSale = keptLine ? await getSalesStore().getSale(keptLine.saleId).catch(() => null) : null
    return { item, locations, contacts, lines, product, keptSale }
  })
  if (res.ok && !res.data) notFound()
  if (!res.ok) return <p role="alert" dir="auto" className="rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm text-bad">{res.message}</p>
  const { item, locations, contacts, lines, product, keptSale } = res.data!
  // On the website = listed (or reserved) through a linked product that is not hidden. Unknown when the website could not be read.
  const live = item.websiteProductId != null && (item.status === 'listed' || item.status === 'reserved')
  const published = product?.state === 'ok' && product.data ? product.data.published !== false : null
  const shown: boolean | null = !live ? false : product === null ? true : published
  // Marked for the website but not there yet: it goes up by itself, so the button is the way to say no.
  const waiting = !live && item.websiteWanted === true
  const canToggle = may('inventory:write') && (live ? published !== null : waiting || allowed('list', item.status))
  const websiteNote = searchParams?.website
  const labels = locationLabels(locations)
  const hidden = { id: item.id, version: item.version }
  const kept = lines.find((l) => keptQty(l) > 0)
  // Empty facts are left out rather than printed as a column of dashes; location always shows, because "where is it" is the question.
  const row = (k: string, v: React.ReactNode, always = false) => (v || always ? <><dt className="text-muted">{k}</dt><dd dir="auto" className="text-ink">{v || 'לא צוין'}</dd></> : null)
  const sellable = allowed('sell_in_store', item.status) && item.quantity > 0 && may('inventory:financial')
  // Sold (in the shop, on the website, or a lot with units still out with a customer): one tap to the return form.
  const returnable = may('inventory:financial') && (!!kept || item.status === 'sold' || item.status === 'delivered')
  const outside = keptSale && isOutsideSale(keptSale.sale.note) && may('inventory:financial') ? keptSale.sale : null
  const requestId = crypto.randomUUID()
  const toggle = canToggle ? (
    <ActionForm action={websiteShownHeAction} hidden={{ id: item.id, show: String(!shown && !waiting) }} label={shown ? 'הסתרה מהאתר' : waiting ? 'לא להעלות לאתר' : 'העלאה לאתר'} busy="שומר…" confirm={shown ? 'להסתיר את הפריט מהחנות באתר? הוא נשאר במלאי ואפשר להחזיר אותו.' : waiting ? 'הפריט לא יעלה לאתר לבד. להמשיך?' : 'להעלות את הפריט לחנות באתר עכשיו?'} />
  ) : null

  return (
    <div className="flex flex-col gap-4">
      {may('crm:read_pii') && allowed('sell_in_store', item.status) && item.status !== 'reserved' ? (
        <Suspense fallback={null}><WantedForItem item={item} write={may('crm:write')} /></Suspense>
      ) : null}
      <div className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-3 sm:flex-row">
        {item.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.photoUrl} alt={item.title} className="aspect-[4/3] w-full rounded-md object-cover sm:aspect-square sm:w-64" />
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex items-start gap-3">
            {item.photoUrl ? null : <Thumb size="lg" />}
            <div className="min-w-0 flex-1">
              <p className="mb-1 inline-flex items-baseline gap-2 rounded-md bg-sunken px-2 py-1"><span className="text-xs text-muted">מק״ט</span><span dir="ltr" className="font-mono text-lg font-bold tracking-wide text-ink">{item.sku}</span></p>
              <h1 className="text-xl font-bold text-ink" dir="auto">{item.title}</h1>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted"><ItemStatusChip status={item.status} lang="he" />{item.quantity > 1 ? <span>{item.quantity} יח׳</span> : null}</p>
            </div>
          </div>
          <p className="num text-3xl font-bold text-ink">{item.priceMinor != null ? formatAgorot(item.priceMinor) : <span className="text-lg font-medium text-muted">ללא מחיר</span>}{item.priceApproved === false ? <span className="ms-2 text-sm font-normal text-warn">הערכת AI, לא אושר</span> : null}</p>
          {sellable || kept || returnable ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              {sellable ? <Link href={`/shop/sell?item=${item.id}`} className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-brand px-8 text-base font-bold text-forest transition-colors duration-150 hover:bg-brand-pressed hover:text-cream"><ShoppingBag aria-hidden className="h-5 w-5" />מכירת הפריט</Link> : null}
              {kept ? <Link href={`/shop/sales/${kept.saleId}`} className="inline-flex h-12 items-center justify-center rounded-full border border-line px-6 text-base font-medium hover:bg-sunken">פתיחת המכירה</Link> : null}
              {returnable ? <Link href={`/shop/return?q=${encodeURIComponent(item.sku)}`} className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-line px-6 text-base font-medium hover:bg-sunken"><Undo2 aria-hidden className="h-5 w-5" />החזרת הפריט</Link> : null}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2"><Link href={`/shop/labels?ids=${item.id}&print=1`} className="inline-flex h-11 items-center gap-2 rounded-full border border-line px-4 text-sm font-medium hover:bg-sunken"><Printer aria-hidden className="h-4 w-4" />הדפסת תווית</Link><QueueButton id={item.id} autoAdd={searchParams?.new === '1'} /></div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-line/70 pt-3 text-sm">
            {row('מיקום', item.locationId ? labels.get(item.locationId) : null, true)}
            {row('רמת חידוש', renewalLabel(item.renewalLevel, 'he'))}
            {item.renewalLevel == null ? row('מצב', item.condition ? CONDITION_LABEL_HE[item.condition] : null) : null}
            {row('קטגוריה', item.category)}
            {row('צבעים', item.colors)}
            {row('חומר', item.material)}
            {row('מידות', item.dimensions)}
            {row('מקור', item.origin)}
            {row('מופיע באתר', shown === null ? 'לא ידוע (האתר לא נקרא)' : shown ? 'כן' : waiting ? 'עוד לא (יעלה לבד)' : 'לא', true)}
            {item.refurbStatus ? row('שיפוץ', `${REFURB_STATUS_LABEL_HE[item.refurbStatus]}${item.refurbLevel ? ` · ${REFURB_LEVEL_LABEL_HE[item.refurbLevel].split(' (')[0]}` : ''}`) : null}
          </dl>
          {item.description ? <p dir="auto" className="whitespace-pre-wrap text-sm text-muted">{item.description}</p> : null}
          {item.notes ? <p dir="auto" className="whitespace-pre-wrap rounded-md border border-line/70 p-2 text-sm text-ink"><span className="text-muted">הערות: </span>{item.notes}</p> : null}
          {websiteNote ? (
            <p role="status" dir="auto" className={`rounded-md border p-2 text-sm ${websiteNote.startsWith('ok') ? 'border-ok/40 text-ok' : 'border-warn/50 bg-warn/5 text-warn'}`}>
              {websiteNote.startsWith('ok') ? `הפריט עלה לאתר.${websiteNote.length > 3 ? ` ${websiteNote.slice(3)}` : ''}` : `הפריט נשמר, אבל לא עלה לאתר: ${websiteNote}`}
            </p>
          ) : null}
          {toggle}
          {outside ? (
            <ActionForm action={undoOutsideSaleAction} hidden={{ saleId: outside.id, requestId }} label="ביטול הסימון נמכר" busy="מבטל…" confirm="לבטל את הסימון? הפריט יחזור למלאי, ומה שנרשם כתשלום יירשם כהחזר." className="flex flex-col gap-1">
              <p dir="auto" className="text-sm text-muted">סומן כנמכר מחוץ למערכת ({outside.number}). אם זו טעות:</p>
            </ActionForm>
          ) : null}
        </div>
      </div>
      <WebsitePhotoPanel item={item} lang="he" locations={locations} canWrite={may('inventory:write')} photoroom={photoroomConfigured()} />
      {item.beforePhotoUrl ? (
        <div className="flex flex-col gap-1">
          <p className="text-sm text-muted">לפני החידוש</p>
          <a href={item.beforePhotoUrl} target="_blank" rel="noreferrer" className="self-start">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={item.beforePhotoUrl} alt="לפני החידוש" className="h-32 w-32 rounded-md border border-line object-cover" />
          </a>
        </div>
      ) : null}
      {allowed('edit', item.status) && may('inventory:write') ? (
        <AnglePanel lang="he" id={item.id} version={item.version} photos={item.extraPhotos ?? []} hasMain={!!item.photoUrl} canWrite />
      ) : <AngleStrip lang="he" photos={item.extraPhotos ?? []} />}

      {allowed('move', item.status) && may('inventory:operate') ? (
        <details className="rounded-lg border border-line bg-surface p-3">
          <summary className="cursor-pointer text-sm font-semibold text-ink">העברה למיקום אחר</summary>
          <ActionForm action={moveItemAction} hidden={hidden} label="העברה" busy="מעביר…" className="mt-2 flex flex-col gap-2">
            <LocationSelect locations={locationOptions(locations)} defaultValue={item.locationId} emptyLabel="ללא מיקום" />
            <Field label="הערה"><input name="note" dir="auto" maxLength={500} className={input} /></Field>
          </ActionForm>
        </details>
      ) : null}

      {OPS.refurb.includes(item.status as 'in_storage') && may('inventory:operate') ? (
        <details className="rounded-lg border border-line bg-surface p-3" open={item.refurbStatus === 'needed' || item.refurbStatus === 'in_progress'}>
          <summary className="cursor-pointer text-sm font-semibold text-ink">שיפוץ</summary>
          <ActionForm action={refurbAction} hidden={hidden} label="שמירה" busy="שומר…" className="mt-2 grid gap-2 sm:grid-cols-2">
            <Field label="סטטוס"><select name="refurbStatus" defaultValue={item.refurbStatus ?? ''} className={input}><option value="">לא צריך</option>{REFURB_STATUSES.map((k) => <option key={k} value={k}>{REFURB_STATUS_LABEL_HE[k]}</option>)}</select></Field>
            <Field label="רמה"><select name="refurbLevel" defaultValue={item.refurbLevel ?? ''} className={input}><option value="">—</option>{REFURB_LEVELS.map((k) => <option key={k} value={k}>{REFURB_LEVEL_LABEL_HE[k]}</option>)}</select></Field>
            {may('crm:read') ? <Field label="משפץ/ת"><select name="refurbContactId" defaultValue={item.refurbContactId ?? ''} className={input}><option value="">—</option>{contacts.map((c) => <option key={c.id} value={c.id}>{contactLabel(c, may('crm:read_pii'))}</option>)}</select></Field> : null}
            <div className="sm:col-span-2"><Field label="הוראות"><textarea name="refurbInstructions" dir="auto" rows={3} maxLength={2000} defaultValue={item.refurbInstructions ?? ''} className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm" /></Field></div>
          </ActionForm>
        </details>
      ) : null}

      {allowed('edit', item.status) && may('inventory:write') ? (
        <details className="rounded-lg border border-line bg-surface p-3">
          <summary className="cursor-pointer text-sm font-semibold text-ink">עריכה · הסתרה מהאתר · סימון נמכר</summary>
          <div className="mt-2 flex flex-col gap-3">
            <section aria-label="הצגה באתר" className="rounded-md border border-line/70 p-3">
              <h2 className="text-sm font-semibold text-ink">הצגה בחנות באתר</h2>
              <p className="mb-2 text-sm text-muted">{shown === null ? 'לא ידוע: האתר לא נקרא עכשיו. נסו לרענן.' : shown ? 'מוצג עכשיו בחנות באתר. הסתרה לא מוחקת את המוצר ולא משנה את המלאי.' : waiting ? 'עוד לא באתר, ויעלה לבד כשיהיה מוכן.' : 'לא מוצג באתר.'}</p>
              {toggle}
            </section>
            {sellable ? (
              <section aria-label="נמכר מחוץ למערכת" className="rounded-md border border-line/70 p-3">
                <h2 className="text-sm font-semibold text-ink">נמכר מחוץ למערכת</h2>
                <p className="mb-2 text-sm text-muted">נמכר בטלפון, ביריד או בתשלום ישיר? רושמים כאן. המלאי, המכירות והאתר מתעדכנים, ושום סכום לא נשלח למסופון.</p>
                <ActionForm action={markSoldOutsideAction} hidden={{ id: item.id, version: item.version, requestId }} label="סימון כנמכר" busy="שומר…" confirm="לסמן את הפריט כנמכר? אם זו טעות, אפשר לבטל מדף הפריט." className="grid gap-2 sm:grid-cols-2">
                  {item.quantity > 1 ? <Field label={`כמה יחידות נמכרו (מתוך ${item.quantity})`}><input name="units" type="number" inputMode="numeric" min={1} max={item.quantity} defaultValue={item.quantity} required className={input} /></Field> : <input type="hidden" name="units" value="1" />}
                  <Field label={item.quantity > 1 ? 'מחיר ליחידה (₪)' : 'מחיר המכירה (₪)'} hint="לא ידוע? השאירו את המחיר המבוקש. 0 = נמסר בלי תשלום."><input name="price" inputMode="decimal" dir="ltr" defaultValue={item.priceMinor != null ? String(item.priceMinor / 100) : ''} placeholder="0" className={input} /></Field>
                  <Field label="איך שולם"><select name="payment" defaultValue="unknown" className={input}>{OUTSIDE_PAYMENTS.map((k) => <option key={k} value={k}>{OUTSIDE_PAYMENT_HE[k]}</option>)}</select></Field>
                  <Field label="הערה (לא חובה)"><input name="note" dir="auto" maxLength={300} placeholder="למשל: נמכר ביריד ברוטשילד" className={input} /></Field>
                </ActionForm>
              </section>
            ) : null}
            <ItemForm
              key={item.version}
              lang="he" base="/shop" mode="edit" initial={valuesOf(item)} hidden={hidden}
              quantityEditable={item.websiteProductId == null}
            />
          </div>
        </details>
      ) : null}
    </div>
  )
}
