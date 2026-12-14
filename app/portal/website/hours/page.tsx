import { listWebsiteContent, SHOP_HOURS_KEYS } from '@/lib/integrations/website/manage'
import { requireWebsiteOwner } from '@/lib/portal/website-owner'
import { DAYS_HE } from '@/lib/portal/website-admin-he'
import { PortalPage, Notice, sourceProblemHe, card, fieldCls } from '@/components/portal/page-shell'
import { FieldHe, HeForm } from '@/components/portal/he-form'
import { saveShopHoursHe } from '../manage-actions'

export const dynamic = 'force-dynamic'

/**
 * שעות החנות (the website manager's tab): when the site takes payment. The
 * shop is always visible; outside these hours checkout is closed. Saved by
 * the console's saveShopHoursAction, each key conditional on what loaded.
 */
export default async function PortalHoursPage() {
  await requireWebsiteOwner()
  const r = await listWebsiteContent()
  const byKey = new Map(r.state === 'ok' ? r.data.items.map((i) => [i.key, i]) : [])
  const v = (k: string) => byKey.get(k)?.value ?? ''
  const days = new Set(v('shop_open_days').split(',').filter(Boolean))
  const hidden = Object.fromEntries(SHOP_HOURS_KEYS.flatMap((k) => [[`was_${k}`, v(k)], [`at_${k}`, byKey.get(k)?.updated_at ?? '']]))

  return (
    <PortalPage title="שעות תשלום באתר" back={{ href: '/portal/website', label: 'חזרה לאתר JAS' }} intro="החנות באתר תמיד מוצגת. אפשר לשלם בה רק בשעות האלה, או כשפותחים או סוגרים אותה ידנית.">
      {r.state !== 'ok' ? (
        <Notice>{sourceProblemHe(r.state, 'ההגדרות מהאתר')}</Notice>
      ) : (
        <div className={card}>
          <HeForm action={saveShopHoursHe} hidden={hidden} label="שמירה באתר">
            <FieldHe label="מצב">
              <select name="shop_status_override" defaultValue={v('shop_status_override') || 'auto'} className={fieldCls}>
                <option value="auto">אוטומטי, לפי השעות</option>
                <option value="open">פתוח עכשיו (ידני)</option>
                <option value="closed">סגור עכשיו (ידני)</option>
              </select>
            </FieldHe>
            <div className="grid grid-cols-2 gap-3">
              <FieldHe label="נפתח"><input type="time" name="shop_open_from" defaultValue={v('shop_open_from')} required dir="ltr" className={fieldCls} /></FieldHe>
              <FieldHe label="נסגר"><input type="time" name="shop_open_to" defaultValue={v('shop_open_to')} required dir="ltr" className={fieldCls} /></FieldHe>
            </div>
            <fieldset>
              <legend className="text-sm font-medium text-ink">ימים</legend>
              <div className="mt-1 flex flex-wrap gap-x-4">
                {DAYS_HE.map((d, i) => (
                  <label key={d} className="inline-flex min-h-11 items-center gap-2 text-base text-ink">
                    <input type="checkbox" name="day" value={i} defaultChecked={days.has(String(i))} className="size-5" /> {d}
                  </label>
                ))}
              </div>
            </fieldset>
          </HeForm>
        </div>
      )}
    </PortalPage>
  )
}
