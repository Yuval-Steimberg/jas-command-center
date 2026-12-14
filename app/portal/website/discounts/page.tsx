import { listWebsiteDiscounts, type WebsiteDiscount } from '@/lib/integrations/website/manage'
import { requireWebsiteOwner } from '@/lib/portal/website-owner'
import { formatDay } from '@/lib/format'
import { PortalPage, Notice, sourceProblemHe, card, fieldCls } from '@/components/portal/page-shell'
import { FieldHe, HeForm } from '@/components/portal/he-form'
import { deleteDiscountHe, saveDiscountHe } from '../manage-actions'

export const dynamic = 'force-dynamic'

const valueHe = (d: Pick<WebsiteDiscount, 'type' | 'value'>) => (d.type === 'percent' ? `${d.value}% הנחה` : `₪${d.value} הנחה`)

/**
 * קודי הנחה (the website manager's שיווק tab), in Hebrew: add, edit, switch
 * off, delete. One code per write through the console's actions; the website
 * keeps the usage count.
 */
export default async function PortalDiscountsPage() {
  await requireWebsiteOwner()
  const r = await listWebsiteDiscounts()

  return (
    <PortalPage title="קודי הנחה באתר" back={{ href: '/portal/website', label: 'חזרה לאתר JAS' }} intro="קוד שהלקוח מקליד בקופה באתר. קוד כבוי לא עובד, אבל נשמר.">
      <details className={card}>
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-base font-bold text-forest">קוד חדש</summary>
        <DiscountFields />
      </details>
      {r.state !== 'ok' ? (
        <Notice>{sourceProblemHe(r.state, 'קודי ההנחה מהאתר')}</Notice>
      ) : !r.data.length ? (
        <p className="text-base text-muted">אין עדיין קודי הנחה.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {r.data.map((d) => (
            <li key={d.code} className={card}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span dir="ltr" className="text-lg font-extrabold text-ink">{d.code}</span>
                <span className="text-base text-ink">{valueHe(d)}</span>
                <span className={d.active ? 'inline-flex h-7 items-center rounded-full bg-sage-soft px-3 text-sm font-medium text-forest' : 'inline-flex h-7 items-center rounded-full bg-sunken px-3 text-sm text-muted'}>{d.active ? 'פעיל' : 'כבוי'}</span>
              </div>
              <p className="mt-1 text-sm text-muted">
                נוצל {d.usedCount ?? 0}{d.usageLimit ? ` מתוך ${d.usageLimit}` : ''} פעמים
                {d.expiresAt ? ` · בתוקף עד ${formatDay(d.expiresAt)}` : ''}
                {d.minOrder ? ` · מינימום הזמנה ₪${d.minOrder}` : ''}
              </p>
              {d.notes ? <p dir="auto" className="mt-1 text-sm text-ink">{d.notes}</p> : null}
              <details className="mt-2">
                <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-forest">עריכה</summary>
                <DiscountFields d={d} />
                <HeForm action={deleteDiscountHe} hidden={{ code: d.code, was: JSON.stringify(d) }} label="מחיקת הקוד" busy="מוחק…" tone="bad" confirm={`למחוק את הקוד ${d.code}? אי אפשר לבטל. אפשר במקום זה לכבות אותו.`} className="mt-3" />
              </details>
            </li>
          ))}
        </ul>
      )}
    </PortalPage>
  )
}

function DiscountFields({ d }: { d?: WebsiteDiscount }) {
  return (
    <HeForm action={saveDiscountHe} hidden={d ? { mode: 'update', code: d.code, was: JSON.stringify(d) } : { mode: 'create' }} label={d ? 'שמירה' : 'הוספת הקוד'} reset={!d} className="mt-2">
      <div className="grid gap-3 sm:grid-cols-2">
        {d ? null : <FieldHe label="הקוד" hint="באנגלית וספרות, למשל SUMMER10"><input name="code" required dir="ltr" maxLength={30} className={fieldCls} /></FieldHe>}
        <FieldHe label="סוג ההנחה">
          <select name="type" defaultValue={d?.type ?? 'percent'} className={fieldCls}>
            <option value="percent">אחוזים</option>
            <option value="amount">סכום בשקלים</option>
          </select>
        </FieldHe>
        <FieldHe label="גובה ההנחה"><input name="value" required inputMode="decimal" dir="ltr" defaultValue={d?.value ?? ''} className={fieldCls} /></FieldHe>
        <FieldHe label="בתוקף עד (לא חובה)"><input type="date" name="expiresAt" dir="ltr" defaultValue={d?.expiresAt?.slice(0, 10) ?? ''} className={fieldCls} /></FieldHe>
        <FieldHe label="כמה פעמים אפשר להשתמש (לא חובה)"><input name="usageLimit" inputMode="numeric" dir="ltr" defaultValue={d?.usageLimit ?? ''} className={fieldCls} /></FieldHe>
        <FieldHe label="מינימום הזמנה ₪ (לא חובה)"><input name="minOrder" inputMode="decimal" dir="ltr" defaultValue={d?.minOrder ?? ''} className={fieldCls} /></FieldHe>
        <FieldHe label="הערה לעצמנו (לא חובה)" wide><input name="notes" dir="auto" maxLength={500} defaultValue={d?.notes ?? ''} className={fieldCls} /></FieldHe>
      </div>
      <label className="flex min-h-11 items-center gap-2 text-base text-ink"><input type="checkbox" name="active" defaultChecked={d ? d.active : true} className="size-5" /> פעיל</label>
    </HeForm>
  )
}
