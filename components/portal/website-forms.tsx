'use client'

import { useState } from 'react'
import { useFormState } from 'react-dom'
import type { WebsiteContentList } from '@/lib/integrations/website/manage'
import type { HeState } from '@/lib/portal/he-messages'
import { ImageUpload } from '@/app/(app)/website/image-upload'
import {
  deleteBlogPostHe,
  deleteProductHe,
  savePartnersHe,
  saveBlogPostHe,
  saveProductFullHe,
  sendCampaignHe,
  setListHe,
  setTextHe,
} from '@/app/portal/website/manage-actions'
import { FieldHe, HeSubmit, Outcome } from './he-form'
import { areaCls, fieldCls } from './page-shell'

/**
 * The website admin's bigger forms for the portal (owner, 2026-12-14): blog
 * posts, the full product form, lists, partner logos, photos and the
 * newsletter. Hebrew, phone-first; each one posts to a manage-actions wrapper
 * around the console's own action, which checks, audits and writes.
 */

const box = 'flex flex-col gap-3 rounded-md border border-line p-3'
const small = 'inline-flex h-11 items-center rounded-full border border-line bg-surface px-4 text-sm text-ink hover:bg-sunken disabled:opacity-40'
const ltrRight = { textAlign: 'right' } as const

/** The console's slugify: lowercase English, digits and dashes. A Hebrew-only title needs a typed address. */
function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-').slice(0, 60)
}

function addLine(list: string, url: string) {
  return list.trim() ? `${list.trim()}\n${url}` : url
}

function Thumb({ src }: { src: string }) {
  if (!/^(https:\/\/|\/[^/])/.test(src)) return null
  // eslint-disable-next-line @next/next/no-img-element -- a preview of an arbitrary link
  return <img src={src} alt="" className="size-24 rounded-md border border-line object-cover" />
}

// ── Blog ─────────────────────────────────────────────────────────────────────

export interface BlogValuesHe {
  id?: number
  updatedAt?: string
  title_he: string
  title_en: string
  slug: string
  excerpt_he: string
  content_he: string
  cover_image: string
  images: string[]
  category: string
  tags: string[]
  author: string
  published: boolean
  featured: boolean
}

export function BlogFormHe({ p }: { p: BlogValuesHe }) {
  const [state, run] = useFormState<HeState, FormData>(saveBlogPostHe, {})
  const [slug, setSlug] = useState(p.slug)
  const [touched, setTouched] = useState(!!p.id)
  const [cover, setCover] = useState(p.cover_image)
  const [gallery, setGallery] = useState(p.images.join('\n'))
  return (
    <form
      action={run}
      onSubmit={(e) => {
        const live = new FormData(e.currentTarget).get('published') === 'on'
        const msg = !p.id
          ? live ? 'ליצור את הכתבה ולפרסם אותה בבלוג באתר?' : 'ליצור את הכתבה כטיוטה (לא תופיע באתר)?'
          : live && !p.published ? 'לפרסם את הכתבה בבלוג באתר?'
          : !live && p.published ? 'להוריד את הכתבה מהבלוג (חזרה לטיוטה)?'
          : 'לשמור את השינויים בכתבה?'
        if (!window.confirm(msg)) e.preventDefault()
      }}
      className="flex flex-col gap-3"
    >
      {p.id ? <input type="hidden" name="id" value={p.id} /> : null}
      {p.updatedAt ? <input type="hidden" name="expectUpdatedAt" value={p.updatedAt} /> : null}
      <input type="hidden" name="wasPublished" value={String(p.published)} />
      <div className="grid gap-3 sm:grid-cols-2">
        <FieldHe label="כותרת"><input name="title_he" defaultValue={p.title_he} required maxLength={200} dir="rtl" className={fieldCls} /></FieldHe>
        <FieldHe label="כותרת באנגלית (לא חובה)" hint="ממנה נבנית כתובת הכתבה">
          <input name="title_en" defaultValue={p.title_en} maxLength={200} dir="ltr" style={ltrRight} onChange={(e) => { if (!touched) setSlug(slugify(e.target.value)) }} className={fieldCls} />
        </FieldHe>
        <FieldHe label="כתובת הכתבה באתר" hint={p.id && p.published ? 'שינוי כתובת של כתבה שפורסמה שובר קישורים קיימים אליה.' : 'אותיות קטנות באנגלית, ספרות ומקפים. למשל how-to-restore-wood'} wide>
          <span className="flex items-center gap-1" dir="ltr">
            <span className="text-sm text-muted">/blog/</span>
            <input name="slug" value={slug} onChange={(e) => { setTouched(true); setSlug(e.target.value) }} required maxLength={80} pattern="[a-z0-9_]+(-[a-z0-9_]+)*" className={fieldCls} />
          </span>
        </FieldHe>
      </div>
      <FieldHe label="תקציר (לא חובה)"><textarea name="excerpt_he" defaultValue={p.excerpt_he} maxLength={1000} rows={2} dir="rtl" className={areaCls} /></FieldHe>
      <FieldHe label="הכתבה" hint="שורה ריקה מתחילה פסקה חדשה. ## בתחילת שורה = כותרת, - = רשימה, **מילה** = מודגש.">
        <textarea name="content_he" defaultValue={p.content_he} maxLength={60000} rows={14} dir="rtl" className={areaCls} />
      </FieldHe>
      <div className={box}>
        <span className="text-sm font-medium text-ink">תמונת שער</span>
        <Thumb src={cover} />
        <ImageUpload folder="blog" label={cover ? 'החלפת תמונת השער' : 'העלאת תמונת שער'} onUploaded={setCover} he />
        <input name="cover_image" value={cover} onChange={(e) => setCover(e.target.value)} maxLength={2000} dir="ltr" style={ltrRight} aria-label="קישור לתמונת השער" placeholder="או קישור לתמונה" className={fieldCls} />
      </div>
      <div className={box}>
        <span className="text-sm font-medium text-ink">תמונות נוספות בכתבה</span>
        <ImageUpload folder="blog" label="העלאת תמונות" multiple onUploaded={(u) => setGallery((g) => addLine(g, u))} he />
        <textarea name="images" value={gallery} onChange={(e) => setGallery(e.target.value)} rows={3} dir="ltr" aria-label="קישורים לתמונות, אחד בכל שורה" className={areaCls} />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <FieldHe label="קטגוריה (לא חובה)"><input name="category" defaultValue={p.category} maxLength={60} dir="auto" className={fieldCls} /></FieldHe>
        <FieldHe label="תגיות, מופרדות בפסיק"><input name="tags" defaultValue={p.tags.join(', ')} dir="auto" className={fieldCls} /></FieldHe>
        <FieldHe label="כותב/ת (לא חובה)"><input name="author" defaultValue={p.author} maxLength={80} dir="auto" className={fieldCls} /></FieldHe>
      </div>
      <div className="flex flex-wrap gap-4">
        <label className="flex min-h-11 items-center gap-2 text-base text-ink"><input type="checkbox" name="published" defaultChecked={p.published} className="size-5" /> מפורסם בבלוג</label>
        <label className="flex min-h-11 items-center gap-2 text-base text-ink"><input type="checkbox" name="featured" defaultChecked={p.featured} className="size-5" /> כתבה מומלצת</label>
      </div>
      <div><HeSubmit label={p.id ? 'שמירה' : 'יצירת הכתבה'} busy="שומר…" tone="primary" /></div>
      <Outcome state={state} />
    </form>
  )
}

export function DeleteBlogHe({ id, updatedAt, slug, title }: { id: number; updatedAt: string; slug: string; title: string }) {
  const [state, run] = useFormState<HeState, FormData>(deleteBlogPostHe, {})
  return (
    <form action={run} onSubmit={(e) => { if (!window.confirm(`למחוק את "${title}" לתמיד? אי אפשר לבטל. כדי להסתיר בלי למחוק, מורידים את הסימון "מפורסם בבלוג".`)) e.preventDefault() }} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="expectUpdatedAt" value={updatedAt} />
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="title" value={title} />
      <div><HeSubmit label="מחיקת הכתבה" busy="מוחק…" tone="bad" /></div>
      <Outcome state={state} />
    </form>
  )
}

// ── Products (the full form) ─────────────────────────────────────────────────

export const CONDITION_HE: Record<string, string> = { excellent: 'מצוין', good: 'טוב', fair: 'סביר', 'as-is': 'כמו שהוא' }

export interface ProductValuesHe {
  id?: number
  updatedAt?: string
  name_he: string
  name_en: string
  slug: string
  description_he: string
  description_en: string
  story_he: string
  story_en: string
  price: string
  original_price: string
  category_id: string
  condition: string
  style: string
  dimensions: string
  material: string
  origin: string
  image_url: string
  images: string[]
  featured: boolean
  quantity: string
  tags: string[]
  /** null = the website has no published column yet. */
  published: boolean | null
}

/**
 * Create or edit a shop product. Stock is typed only for a NEW product: after
 * that it follows the inventory and the shop counter (a hand change on the
 * website opens a mismatch task), so an edit sends the quantity as loaded.
 */
export function ProductFormHe({ p, categories }: { p: ProductValuesHe; categories: { id: number; name_he: string }[] }) {
  const [state, run] = useFormState<HeState, FormData>(saveProductFullHe, {})
  const [slug, setSlug] = useState(p.slug)
  const [touched, setTouched] = useState(!!p.id)
  const [image, setImage] = useState(p.image_url)
  const [gallery, setGallery] = useState(p.images.join('\n'))
  return (
    <form
      action={run}
      onSubmit={(e) => {
        const live = p.published === null ? true : new FormData(e.currentTarget).get('published') === 'on'
        const msg = !p.id
          ? live ? 'ליצור את המוצר ולהציג אותו בחנות באתר?' : 'ליצור את המוצר כטיוטה (לא יופיע בחנות)?'
          : p.published !== null && live && !p.published ? 'להציג את המוצר בחנות באתר?'
          : p.published && !live ? 'להוריד את המוצר מהחנות (חזרה לטיוטה)?'
          : `לשמור את השינויים ב"${p.name_he}" בחנות באתר?`
        if (!window.confirm(msg)) e.preventDefault()
      }}
      className="flex flex-col gap-4"
    >
      {p.id ? <input type="hidden" name="id" value={p.id} /> : null}
      {p.updatedAt ? <input type="hidden" name="expectUpdatedAt" value={p.updatedAt} /> : null}
      <input type="hidden" name="was_slug" value={p.slug} />
      <input type="hidden" name="was_price" value={p.price} />
      <input type="hidden" name="was_quantity" value={p.quantity} />
      <input type="hidden" name="was_published" value={String(p.published)} />
      {p.published !== null ? <input type="hidden" name="hasPublished" value="1" /> : null}
      {p.id ? <input type="hidden" name="quantity" value={p.quantity} /> : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <FieldHe label="שם המוצר"><input name="name_he" defaultValue={p.name_he} required maxLength={200} dir="rtl" className={fieldCls} /></FieldHe>
        <FieldHe label="שם באנגלית (לא חובה)" hint="ממנו נבנית כתובת המוצר">
          <input name="name_en" defaultValue={p.name_en} maxLength={200} dir="ltr" style={ltrRight} onChange={(e) => { if (!touched) setSlug(slugify(e.target.value)) }} className={fieldCls} />
        </FieldHe>
        <FieldHe label="כתובת המוצר באתר" hint={p.id ? 'שינוי הכתובת שובר קישורים ושיתופים קיימים של המוצר.' : 'אותיות קטנות באנגלית, ספרות ומקפים. למשל teak-armchair'} wide>
          <span className="flex items-center gap-1" dir="ltr">
            <span className="text-sm text-muted">/product/</span>
            <input name="slug" value={slug} onChange={(e) => { setTouched(true); setSlug(e.target.value) }} required maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" className={fieldCls} />
          </span>
        </FieldHe>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <FieldHe label="מחיר ₪"><input name="price" defaultValue={p.price} required inputMode="decimal" dir="ltr" className={fieldCls} /></FieldHe>
        <FieldHe label="מחיר לפני הנחה ₪ (לא חובה)"><input name="original_price" defaultValue={p.original_price} inputMode="decimal" dir="ltr" className={fieldCls} /></FieldHe>
        {p.id ? (
          <FieldHe label="כמות במלאי" hint="מתעדכנת לבד מהמלאי ומהקופה.">
            <span className="flex h-11 items-center text-base text-ink">{p.quantity}</span>
          </FieldHe>
        ) : (
          <FieldHe label="כמות במלאי" hint="0 = מוצג כאזל."><input name="quantity" defaultValue={p.quantity} required inputMode="numeric" dir="ltr" className={fieldCls} /></FieldHe>
        )}
        <FieldHe label="מצב">
          <select name="condition" defaultValue={p.condition || 'good'} className={fieldCls}>
            {Object.entries(CONDITION_HE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </FieldHe>
        <FieldHe label="קטגוריה">
          <select name="category_id" defaultValue={p.category_id} className={fieldCls}>
            <option value="">בלי קטגוריה</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name_he}</option>)}
          </select>
        </FieldHe>
      </div>

      <div className={box}>
        <span className="text-sm font-medium text-ink">תמונה ראשית</span>
        <Thumb src={image} />
        <ImageUpload folder="products" label={image ? 'החלפת התמונה הראשית' : 'העלאת תמונה ראשית'} onUploaded={setImage} he />
        <input name="image_url" value={image} onChange={(e) => setImage(e.target.value)} required maxLength={2000} dir="ltr" style={ltrRight} aria-label="קישור לתמונה הראשית" placeholder="או קישור לתמונה" className={fieldCls} />
      </div>
      <div className={box}>
        <span className="text-sm font-medium text-ink">תמונות נוספות</span>
        <ImageUpload folder="products" label="העלאת תמונות" multiple onUploaded={(u) => setGallery((g) => addLine(g, u))} he />
        <textarea name="images" value={gallery} onChange={(e) => setGallery(e.target.value)} rows={3} dir="ltr" aria-label="קישורים לתמונות, אחד בכל שורה" className={areaCls} />
        <span className="text-sm text-muted">התמונות מוקטנות בטלפון ונשמרות באתר. הן מופיעות במוצר אחרי השמירה.</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <FieldHe label="תיאור"><textarea name="description_he" defaultValue={p.description_he} maxLength={10000} rows={5} dir="rtl" className={areaCls} /></FieldHe>
        <FieldHe label="הסיפור של הפריט (לא חובה)"><textarea name="story_he" defaultValue={p.story_he} maxLength={10000} rows={5} dir="rtl" className={areaCls} /></FieldHe>
        <FieldHe label="תיאור באנגלית (לא חובה)"><textarea name="description_en" defaultValue={p.description_en} maxLength={10000} rows={3} dir="ltr" className={areaCls} /></FieldHe>
        <FieldHe label="הסיפור באנגלית (לא חובה)"><textarea name="story_en" defaultValue={p.story_en} maxLength={10000} rows={3} dir="ltr" className={areaCls} /></FieldHe>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <FieldHe label="סגנון"><input name="style" defaultValue={p.style} maxLength={100} dir="auto" className={fieldCls} /></FieldHe>
        <FieldHe label="מידות"><input name="dimensions" defaultValue={p.dimensions} maxLength={200} dir="auto" className={fieldCls} /></FieldHe>
        <FieldHe label="חומר"><input name="material" defaultValue={p.material} maxLength={200} dir="auto" className={fieldCls} /></FieldHe>
        <FieldHe label="מקור"><input name="origin" defaultValue={p.origin} maxLength={200} dir="auto" className={fieldCls} /></FieldHe>
        <FieldHe label="תגיות, מופרדות בפסיק" wide><input name="tags" defaultValue={p.tags.join(', ')} dir="auto" className={fieldCls} /></FieldHe>
      </div>

      <div className="flex flex-wrap gap-4">
        {p.published !== null ? <label className="flex min-h-11 items-center gap-2 text-base text-ink"><input type="checkbox" name="published" defaultChecked={p.published} className="size-5" /> מוצג בחנות</label> : null}
        <label className="flex min-h-11 items-center gap-2 text-base text-ink"><input type="checkbox" name="featured" defaultChecked={p.featured} className="size-5" /> מומלץ בדף הבית</label>
      </div>
      <div><HeSubmit label={p.id ? 'שמירה בחנות' : 'יצירת המוצר'} busy="שומר…" tone="primary" /></div>
      <Outcome state={state} />
    </form>
  )
}

export function DeleteProductHe({ id, updatedAt, slug, name }: { id: number; updatedAt: string; slug: string; name: string }) {
  const [state, run] = useFormState<HeState, FormData>(deleteProductHe, {})
  return (
    <form action={run} onSubmit={(e) => { if (!window.confirm(`למחוק את "${name}" מהחנות לתמיד? אי אפשר לבטל. כדי להסתיר בלי למחוק, מורידים את הסימון "מוצג בחנות".`)) e.preventDefault() }} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="expectUpdatedAt" value={updatedAt} />
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="name" value={name} />
      <div><HeSubmit label="מחיקת המוצר" busy="מוחק…" tone="bad" /></div>
      <Outcome state={state} />
    </form>
  )
}

// ── Lists, photos and partner logos (site texts) ─────────────────────────────

type Row = Record<string, string>

function parseRows(value: string): Row[] {
  try {
    const v = JSON.parse(value)
    return Array.isArray(v) ? v.filter((r) => r && typeof r === 'object') : []
  } catch {
    return []
  }
}

/** A list on the site (menu, footer links, team, board, workshops): add, remove, reorder, then save the whole list once. */
export function ListFieldHe({ item }: { item: { key: string; label: string; value: string; updatedAt: string | null; list: WebsiteContentList } }) {
  const [state, run] = useFormState<HeState, FormData>(setListHe, {})
  const [rows, setRows] = useState<Row[]>(() => parseRows(item.value))
  const { fields, maxItems } = item.list
  const set = (i: number, name: string, v: string) => setRows((rs) => rs.map((r, n) => (n === i ? { ...r, [name]: v } : r)))
  const move = (i: number, d: -1 | 1) =>
    setRows((rs) => {
      const j = i + d
      if (j < 0 || j >= rs.length) return rs
      const next = [...rs]
      ;[next[i], next[j]] = [next[j]!, next[i]!]
      return next
    })
  return (
    <form action={run} onSubmit={(e) => { if (!window.confirm(`לעדכן את "${item.label}" באתר (${rows.length} פריטים)?`)) e.preventDefault() }} className="flex flex-col gap-3">
      <input type="hidden" name="key" value={item.key} />
      <input type="hidden" name="was" value={item.value} />
      <input type="hidden" name="expectUpdatedAt" value={item.updatedAt ?? ''} />
      <input type="hidden" name="value" value={JSON.stringify(rows)} />
      <p className="font-bold text-ink" dir="auto">{item.label}</p>
      {rows.length ? (
        <ol className="flex flex-col gap-3">
          {rows.map((r, i) => (
            <li key={i} className={box}>
              <span className="text-sm text-muted">פריט {i + 1}</span>
              {fields.map((f) => (
                <div key={f.name} className="flex flex-col gap-1">
                  <label className="flex flex-col gap-1">
                    <span className="text-sm font-medium text-ink" dir="auto">{f.label}{f.required ? '' : ' (לא חובה)'}</span>
                    {f.type === 'textarea' ? (
                      <textarea value={r[f.name] ?? ''} onChange={(e) => set(i, f.name, e.target.value)} maxLength={f.max} rows={3} dir="auto" className={areaCls} />
                    ) : (
                      <input value={r[f.name] ?? ''} onChange={(e) => set(i, f.name, e.target.value)} maxLength={f.max} required={f.required} dir={f.type === 'text' ? 'auto' : 'ltr'} style={f.type === 'text' ? undefined : ltrRight} placeholder={f.type === 'path' ? '/about' : ''} className={fieldCls} />
                    )}
                  </label>
                  {f.type === 'image' ? (
                    <>
                      <Thumb src={r[f.name] ?? ''} />
                      <ImageUpload folder="content" label="העלאת תמונה" onUploaded={(url) => set(i, f.name, url)} he />
                    </>
                  ) : null}
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className={small}>למעלה</button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} className={small}>למטה</button>
                <button type="button" onClick={() => setRows((rs) => rs.filter((_, n) => n !== i))} className={small}>הסרה</button>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted">הרשימה ריקה: האתר לא יציג כאן כלום.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setRows((rs) => [...rs, Object.fromEntries(fields.map((f) => [f.name, '']))])} disabled={rows.length >= maxItems} className={small}>הוספת פריט</button>
        <HeSubmit label="שמירת הרשימה באתר" busy="שומר…" tone="primary" />
      </div>
      <Outcome state={state} />
    </form>
  )
}

/** A photo or a video on the site: upload a new photo (or paste a link), then save. */
export function MediaFieldHe({ item }: { item: { key: string; label: string; type: 'image' | 'video'; value: string; updatedAt: string | null } }) {
  const [state, run] = useFormState<HeState, FormData>(setTextHe, {})
  const [value, setValue] = useState(item.value)
  return (
    <form action={run} onSubmit={(e) => { if (!window.confirm(`להחליף את "${item.label}" באתר?`)) e.preventDefault() }} className="flex flex-col gap-2">
      <input type="hidden" name="key" value={item.key} />
      <input type="hidden" name="was" value={item.value} />
      <input type="hidden" name="expectUpdatedAt" value={item.updatedAt ?? ''} />
      <p className="font-bold text-ink" dir="auto">{item.label}</p>
      {item.type === 'image' ? <Thumb src={value} /> : null}
      {item.type === 'image' ? <ImageUpload folder="content" label="העלאת תמונה חדשה" onUploaded={setValue} he /> : null}
      <input name="value" value={value} onChange={(e) => setValue(e.target.value)} maxLength={2000} dir="ltr" style={ltrRight} aria-label={item.type === 'image' ? 'קישור לתמונה' : 'קישור לסרטון'} className={fieldCls} />
      {item.type === 'video' ? <span className="text-sm text-muted">סרטון מחליפים בקישור (למשל מיוטיוב).</span> : null}
      <div><HeSubmit label="שמירה באתר" busy="שומר…" tone="primary" /></div>
      <Outcome state={state} />
    </form>
  )
}

/** The partner logos on the home page (one list on the website). */
export function PartnersFormHe({ raw, updatedAt }: { raw: string; updatedAt: string | null }) {
  const [state, run] = useFormState<HeState, FormData>(savePartnersHe, {})
  const partners = parseRows(raw).filter((p) => typeof p.name === 'string' && typeof p.logo === 'string')
  const [logos, setLogos] = useState(() => partners.map((p) => p.logo!))
  const [newLogo, setNewLogo] = useState('')
  return (
    <form action={run} onSubmit={(e) => { if (!window.confirm('לעדכן את הלוגואים של השותפים בדף הבית?')) e.preventDefault() }} className="flex flex-col gap-3">
      <input type="hidden" name="was" value={raw} />
      <input type="hidden" name="expectUpdatedAt" value={updatedAt ?? ''} />
      {partners.length ? (
        <ul className="flex flex-col gap-3">
          {partners.map((p, i) => (
            <li key={i} className={box}>
              <Thumb src={logos[i] ?? ''} />
              <FieldHe label="שם"><input name="name" defaultValue={p.name} maxLength={100} dir="auto" className={fieldCls} /></FieldHe>
              <ImageUpload folder="partners" label="החלפת הלוגו" onUploaded={(u) => setLogos((ls) => ls.map((l, n) => (n === i ? u : l)))} he />
              <input name="logo" value={logos[i] ?? ''} onChange={(e) => setLogos((ls) => ls.map((l, n) => (n === i ? e.target.value : l)))} maxLength={2000} dir="ltr" style={ltrRight} aria-label={`קישור ללוגו של ${p.name}`} className={fieldCls} />
              <label className="flex min-h-11 items-center gap-2 text-base text-ink"><input type="checkbox" name="remove" value={i} className="size-5" /> להסיר את השותף</label>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">אין עדיין שותפים.</p>
      )}
      <div className={box}>
        <span className="text-sm font-medium text-ink">שותף חדש</span>
        <FieldHe label="שם"><input name="new_name" maxLength={100} dir="auto" className={fieldCls} /></FieldHe>
        <Thumb src={newLogo} />
        <ImageUpload folder="partners" label="העלאת לוגו" onUploaded={setNewLogo} he />
        <input name="new_logo" value={newLogo} onChange={(e) => setNewLogo(e.target.value)} maxLength={2000} dir="ltr" style={ltrRight} aria-label="קישור ללוגו" placeholder="או קישור ללוגו" className={fieldCls} />
      </div>
      <div><HeSubmit label="שמירה באתר" busy="שומר…" tone="primary" /></div>
      <Outcome state={state} />
    </form>
  )
}

// ── Newsletter ───────────────────────────────────────────────────────────────

/**
 * Write and send a newsletter. The request id is fixed for this page load, so
 * a second tap on שליחה is refused by the website instead of emailing everyone
 * twice. A new newsletter = reload the page.
 */
export function CampaignFormHe({ subscribers }: { subscribers: number | null }) {
  const [state, run] = useFormState<HeState, FormData>(sendCampaignHe, {})
  const [requestId] = useState(() => crypto.randomUUID())
  const all = subscribers == null ? 'כל הנרשמים' : `${subscribers} נרשמים`
  return (
    <form
      action={run}
      onSubmit={(e) => {
        const mode = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value
        const subject = new FormData(e.currentTarget).get('subject')
        const msg = mode === 'test' ? 'לשלוח עותק ניסיון אליך בלבד?' : `לשלוח את "${subject}" עכשיו ל${subscribers == null ? 'כל הנרשמים' : `-${all}`}? אי אפשר לבטל.`
        if (!window.confirm(msg)) e.preventDefault()
      }}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="requestId" value={requestId} />
      <FieldHe label="נושא המייל"><input name="subject" required maxLength={200} dir="auto" className={fieldCls} /></FieldHe>
      <FieldHe label="ההודעה" hint="טקסט רגיל. שורה ריקה מתחילה פסקה חדשה, וקישור שמתחיל ב-https:// הופך ללחיץ. נשלח בעיצוב הדיוור של האתר.">
        <textarea name="bodyText" required maxLength={20000} rows={10} dir="auto" className={areaCls} />
      </FieldHe>
      <div className="flex flex-wrap gap-2">
        <HeSubmit name="mode" value="test" label="שליחת ניסיון אליי" busy="שולח…" tone="quiet" />
        <HeSubmit name="mode" value="send" label={subscribers == null ? 'שליחה לכל הנרשמים' : `שליחה ל-${subscribers} נרשמים`} busy="שולח…" tone="primary" />
      </div>
      <Outcome state={state} />
    </form>
  )
}
