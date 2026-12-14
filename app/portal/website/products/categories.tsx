import { FieldHe, HeForm } from '@/components/portal/he-form'
import { fieldCls } from '@/components/portal/page-shell'
import { createCategoryHe, setLowStockHe } from '../manage-actions'

/** Shop categories and the low-stock alert, shared by the product pages. */
export function CategoryAndStockSettings({ threshold }: { threshold: number | null }) {
  return (
    <div className="flex flex-col gap-5">
      <HeForm action={createCategoryHe} label="הוספת קטגוריה" busy="מוסיף…" reset tone="quiet">
        <div className="grid gap-3 sm:grid-cols-2">
          <FieldHe label="קטגוריה חדשה"><input name="name_he" required maxLength={100} dir="rtl" className={fieldCls} /></FieldHe>
          <FieldHe label="שם באנגלית (לא חובה)"><input name="name_en" maxLength={100} dir="ltr" className={fieldCls} /></FieldHe>
        </div>
      </HeForm>
      {threshold != null ? (
        <HeForm action={setLowStockHe} hidden={{ was: threshold }} label="שמירה" tone="quiet">
          <FieldHe label="התראה על מלאי נמוך" hint="מוצר עם הכמות הזו או פחות מסומן כמלאי נמוך בניהול האתר.">
            <input name="threshold" defaultValue={threshold} inputMode="numeric" dir="ltr" className={`${fieldCls} max-w-32`} />
          </FieldHe>
        </HeForm>
      ) : null}
    </div>
  )
}
