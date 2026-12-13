import { requirePageAccess } from '@/lib/auth/session'
import { CONTACT_ROLES } from '@/lib/ops/types'
import { CONTACT_ROLE_HE } from '@/lib/portal/he-messages'
import { FieldHe, HeForm } from '@/components/portal/he-form'
import { PortalPage, areaCls, fieldCls } from '@/components/portal/page-shell'
import { saveCustomerHe } from './actions'

export const dynamic = 'force-dynamic'

/** לקוח חדש, in Hebrew, inside the portal (owner, 2026-12-13). The same contact record as the console's /crm/new. */
export default async function PortalNewCustomerPage() {
  await requirePageAccess('crm:write')
  return (
    <PortalPage title="לקוח חדש" intro="שם, טלפון ומה מחפשים. אם המייל או הטלפון כבר שייכים למישהו, נגיד למי, כדי שלא יהיו שני כרטיסים לאותו אדם.">
      <div className="rounded-lg border border-line bg-surface p-4 sm:p-5">
        <HeForm action={saveCustomerHe} label="הוספה" reset>
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldHe label="שם מלא"><input name="fullName" required dir="auto" maxLength={200} className={fieldCls} /></FieldHe>
            <FieldHe label="אדם או עסק">
              <select name="kind" defaultValue="person" className={fieldCls}>
                <option value="person">אדם</option>
                <option value="company">עסק או ארגון</option>
              </select>
            </FieldHe>
            <FieldHe label="טלפון"><input name="phone" type="tel" dir="ltr" maxLength={40} className={fieldCls} /></FieldHe>
            <FieldHe label="מייל"><input name="email" type="email" dir="ltr" maxLength={200} className={fieldCls} /></FieldHe>
          </div>
          <fieldset>
            <legend className="mb-1 text-sm font-medium text-ink">מי זה</legend>
            <div className="flex flex-wrap gap-x-5">
              {CONTACT_ROLES.map((r) => (
                <label key={r} className="flex min-h-11 items-center gap-2 text-base">
                  <input type="checkbox" name="roles" value={r} defaultChecked={r === 'customer'} className="size-5" /> {CONTACT_ROLE_HE[r]}
                </label>
              ))}
            </div>
          </fieldset>
          <FieldHe label="מה מחפשים, והערות"><textarea name="notes" dir="auto" maxLength={2000} rows={3} className={areaCls} /></FieldHe>
        </HeForm>
      </div>
    </PortalPage>
  )
}
