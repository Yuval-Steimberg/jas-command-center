'use client'

import { FieldHe, HeForm } from '@/components/portal/he-form'
import { areaCls, fieldCls } from '@/components/portal/page-shell'
import { proposePlaceHe, removePlaceHe } from './actions'

export type PlaceHe = { id: number; name: string; sub: string | null; cat: string; lat: number; lng: number; desc: string | null; hours: string | null; contact: string | null; address: string | null }

/** Add (no place) or change (with place) one place on the map. Nothing changes on the public map until it is approved. */
export function PlaceFormHe({ place, categories }: { place?: PlaceHe; categories: { key: string; label: string }[] }) {
  const v = (k: keyof PlaceHe) => (place ? String(place[k] ?? '') : '')
  return (
    <HeForm action={proposePlaceHe} hidden={place ? { id: place.id } : {}} label={place ? 'שליחת השינוי' : 'הוספת המקום'} busy="שולח…" reset={!place}>
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldHe label="שם המקום"><input name="name" required defaultValue={v('name')} dir="auto" className={fieldCls} /></FieldHe>
        <FieldHe label="קטגוריה">
          <select name="cat" defaultValue={place?.cat ?? categories[0]?.key} className={fieldCls}>
            {categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </FieldHe>
        <FieldHe label="שורה קצרה מתחת לשם"><input name="sub" defaultValue={v('sub')} dir="auto" className={fieldCls} /></FieldHe>
        <FieldHe label="כתובת"><input name="address" defaultValue={v('address')} dir="auto" className={fieldCls} /></FieldHe>
        <FieldHe label="קו רוחב (lat)" hint="מגוגל מפות: לחיצה ימנית על המקום, והמספר הראשון"><input name="lat" type="number" step="any" required defaultValue={v('lat')} dir="ltr" className={fieldCls} /></FieldHe>
        <FieldHe label="קו אורך (lng)" hint="המספר השני"><input name="lng" type="number" step="any" required defaultValue={v('lng')} dir="ltr" className={fieldCls} /></FieldHe>
        <FieldHe label="שעות פתיחה"><input name="hours" defaultValue={v('hours')} dir="auto" className={fieldCls} /></FieldHe>
        <FieldHe label="טלפון או קישור"><input name="contact" defaultValue={v('contact')} dir="auto" className={fieldCls} /></FieldHe>
      </div>
      <FieldHe label="תיאור"><textarea name="desc" rows={3} defaultValue={v('desc')} dir="auto" className={areaCls} /></FieldHe>
      <FieldHe label="למה משנים" hint="נשמר עם הבקשה"><input name="reason" required minLength={3} maxLength={300} dir="auto" className={fieldCls} /></FieldHe>
    </HeForm>
  )
}

export function RemovePlaceFormHe({ place }: { place: { id: number; name: string } }) {
  return (
    <HeForm action={removePlaceHe} hidden={{ id: place.id }} label="בקשה להסיר מהמפה" busy="שולח…" tone="bad" confirm={`להסיר את "${place.name}" מהמפה? המקום יורד מהמפה רק אחרי שיאשרו את הבקשה.`} className="border-t border-line pt-4">
      <FieldHe label="למה מסירים"><input name="reason" required minLength={3} maxLength={300} dir="auto" className={fieldCls} /></FieldHe>
    </HeForm>
  )
}
