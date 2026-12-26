import type { Item } from '@/lib/ops/types'
import { sortByAngle } from './angles'

/**
 * Catalog photos and "goes on the website by itself" (owner, 2026-11-06).
 * Pure: the rules the item card, the automatic step and the website draft all
 * read, so they can never disagree.
 *
 * The catalog photo is made by Photoroom from the main photo: background removed,
 * a cream studio backdrop, a soft shadow, light corrected without shifting hue or
 * saturation. Nothing that redraws the item itself (beautify, upscale, uncrop,
 * text removal, AI edit) is ever asked for: these are used, renewed pieces, and a
 * photo that hides a scratch or changes a colour turns into a return.
 */

const https = (u: string | null | undefined): u is string => {
  if (!u) return false
  try {
    return new URL(u).protocol === 'https:'
  } catch {
    return false
  }
}

/** Migration 0016 has run when the store returns its columns (null/false), not undefined. */
export const catalogColumns = (item: Pick<Item, 'catalogPhotoUrl'>) => item.catalogPhotoUrl !== undefined

/** The catalog photo that belongs to the CURRENT main photo, or null (none, stale, or switched off). */
export function currentCatalogPhoto(item: Pick<Item, 'photoUrl' | 'catalogPhotoUrl' | 'catalogPhotoFrom' | 'catalogPhotoOff'>): string | null {
  if (item.catalogPhotoOff === true) return null
  if (!https(item.catalogPhotoUrl) || !item.photoUrl || item.catalogPhotoFrom !== item.photoUrl) return null
  return item.catalogPhotoUrl
}

/**
 * What the website shows: the catalog photo as the main image when there is a
 * current one, and every untouched original in the gallery, so a customer can
 * always see the real piece, wear included.
 *
 * With a catalog photo, the original main photo is labelled `#original` (or
 * `#original=retake` when the shot is cut off or cluttered). The website sorts
 * its shop by that label, clean photos first (`src/lib/productPhotos.ts`
 * there, `photoRank`; keep the two equal). A fragment never reaches a server.
 */
export function websitePhotos(item: Pick<Item, 'photoUrl' | 'extraPhotos' | 'catalogPhotoUrl' | 'catalogPhotoFrom' | 'catalogPhotoOff'> & { catalogPhotoError?: string | null }): { main: string; gallery: string[] } {
  const catalog = currentCatalogPhoto(item)
  // Extra angles in a fixed order (side, back, inside, close-up, wear), each keeping its label (`angles.ts`).
  const originals = [item.photoUrl, ...sortByAngle(item.extraPhotos ?? [])].filter(https)
  const main = catalog ?? item.photoUrl ?? ''
  const gallery = (catalog ? originals : originals.slice(1)).filter((u, i, all) => u !== main && all.indexOf(u) === i).slice(0, 30)
  if (!catalog) return { main, gallery }
  const label = retakeReason({ ...item, catalogPhotoError: item.catalogPhotoError ?? null }) ? '#original=retake' : '#original'
  return { main, gallery: gallery.map((u) => (u === item.photoUrl ? `${u}${label}` : u)) }
}

/**
 * A failure that is the Photoroom ACCOUNT's (no credit, key refused), not the
 * photo's. Its text starts with the words `photoroom.ts` writes for 402 / 401 /
 * 403. Such a photo is tried again once the account works (Dec 2026: the plan's
 * images ran out on 6 Nov and 216 listed items were left on the original for good).
 */
export const ACCOUNT_FAILURE = /^(No catalog photo: )?(the Photoroom account is out of credit|Photoroom refused the API key)/
export const isAccountFailure = (error: string | null | undefined) => !!error && ACCOUNT_FAILURE.test(error)

/**
 * What the before/after check wrote on the item (`photo-check.ts`), kept in
 * catalogPhotoError. DAMAGED = the edit was thrown away, the website keeps the
 * original. RETAKE = the edit is used, but only a new photo can make it good.
 */
export const EDIT_DAMAGED = 'העריכה פגעה בפריט: '
export const RETAKE = 'כדאי לצלם שוב: '

/** Why this item's current main photo should be taken again, or null. A new main photo clears it. */
export function retakeReason(item: Pick<Item, 'photoUrl' | 'catalogPhotoFrom' | 'catalogPhotoError'>): string | null {
  const e = item.catalogPhotoError
  if (!e || !item.photoUrl || item.catalogPhotoFrom !== item.photoUrl) return null
  return e.startsWith(EDIT_DAMAGED) || e.startsWith(RETAKE) ? e : null
}

/**
 * Should a catalog photo be made now? Never twice for the same photo when the
 * photo itself failed (that waits for "remake"); an account failure is retried.
 */
export function needsCatalogPhoto(item: Pick<Item, 'photoUrl' | 'catalogPhotoUrl' | 'catalogPhotoFrom' | 'catalogPhotoOff'> & { catalogPhotoError?: string | null }): boolean {
  if (!catalogColumns(item) || item.catalogPhotoOff === true || !https(item.photoUrl)) return false
  if (item.catalogPhotoFrom !== item.photoUrl) return true
  return !https(item.catalogPhotoUrl) && isAccountFailure(item.catalogPhotoError)
}

/**
 * Only new products are edited automatically (yuval, 2026-12-26: keep what was
 * done, leave the rest of the website as it is). New = added to the inventory
 * from this moment. An older item keeps its original photo, also when it goes
 * on the website later; "make again" on the item card edits it on request.
 */
export const AUTO_EDIT_FROM = '2026-12-26T20:23:00.000Z'

/** Does the system edit this photo by itself? A new product, or a new photo of an item whose earlier photo was already edited. */
export function autoCatalogPhoto(item: Pick<Item, 'createdAt' | 'photoUrl' | 'catalogPhotoUrl' | 'catalogPhotoFrom' | 'catalogPhotoOff'> & { catalogPhotoError?: string | null }): boolean {
  if (!needsCatalogPhoto(item)) return false
  if (Date.parse(item.createdAt) >= Date.parse(AUTO_EDIT_FROM)) return true
  const edited = https(item.catalogPhotoUrl) || !!item.catalogPhotoError?.startsWith(EDIT_DAMAGED)
  return edited && item.catalogPhotoFrom !== item.photoUrl
}

export type CatalogState = 'unavailable' | 'none' | 'ready' | 'failed' | 'original' | 'pending'

/** For the item card. `unavailable` = migration 0016 not run. */
export function catalogState(item: Pick<Item, 'photoUrl' | 'catalogPhotoUrl' | 'catalogPhotoFrom' | 'catalogPhotoOff' | 'catalogPhotoError'>): CatalogState {
  if (!catalogColumns(item)) return 'unavailable'
  if (!https(item.photoUrl)) return 'none'
  if (item.catalogPhotoOff === true) return 'original'
  if (currentCatalogPhoto(item)) return 'ready'
  if (item.catalogPhotoFrom === item.photoUrl && item.catalogPhotoError) return 'failed'
  return 'pending'
}

/** Why an item is not going on the website yet. Empty = ready. */
export type WebsiteBlocker = 'status' | 'photo' | 'price' | 'price_not_approved' | 'workshop' | 'stock'

const WORKSHOP = /בית מלאכה|סדנה|workshop/i

/** Is this item still at the workshop (its place is named so)? Shared by the website gate and the "not selling" list. */
export function inWorkshop(item: Pick<Item, 'locationId'>, locations: readonly { id: string; name: string }[]): boolean {
  const loc = item.locationId ? locations.find((l) => l.id === item.locationId) : undefined
  return !!loc && WORKSHOP.test(loc.name)
}

/**
 * The gate for the automatic path. A person pressing "put on the website" is
 * their own decision; this is what lets an item go up with nobody pressing
 * anything: in storage, a photo, an asking price someone approved (the AI's
 * estimate never goes up alone), and not still in the workshop.
 */
export function websiteBlockers(
  item: Pick<Item, 'status' | 'photoUrl' | 'priceMinor' | 'priceApproved' | 'quantity' | 'locationId'>,
  locations: readonly { id: string; name: string }[],
): WebsiteBlocker[] {
  const out: WebsiteBlocker[] = []
  if (item.status !== 'in_storage') out.push('status')
  if (!https(item.photoUrl)) out.push('photo')
  if (!item.priceMinor || item.priceMinor <= 0) out.push('price')
  else if (item.priceApproved === false) out.push('price_not_approved')
  if (item.quantity < 1) out.push('stock')
  if (inWorkshop(item, locations)) out.push('workshop')
  return out
}

export const BLOCKER_LABEL_HE: Record<WebsiteBlocker, string> = {
  status: 'הפריט לא במלאי',
  photo: 'אין תמונה',
  price: 'אין מחיר',
  price_not_approved: 'המחיר עוד לא אושר',
  workshop: 'הפריט בבית המלאכה',
  stock: 'אין יחידות במלאי',
}
export const BLOCKER_LABEL: Record<WebsiteBlocker, string> = {
  status: 'it is not in storage',
  photo: 'no photo',
  price: 'no asking price',
  price_not_approved: 'the price is not approved yet',
  workshop: 'it is still in the workshop',
  stock: 'no units in stock',
}

/**
 * What the photo is OF, in the singular English Photoroom's text-guided
 * segmentation wants, from our Hebrew category. Shop photos stand on display:
 * a vase, a story card or a JAS miniature on a console table are kept by the
 * default cut-out, so the buyer cannot tell what is for sale (yuval, 2026-12-26).
 * null = no rule matched ("אחר" and the like): the default cut-out is used.
 * Order matters: the first match wins, compounds before their parts.
 */
const SUBJECTS: readonly (readonly [RegExp, string])[] = [
  [/קונסול/, 'console table'],
  [/שולחן/, 'table'],
  [/כיסא|כסא/, 'chair'],
  [/שרפרף/, 'stool'],
  [/כורס/, 'armchair'],
  [/ספה/, 'sofa'],
  [/ספסל/, 'bench'],
  [/ויטרינ/, 'display cabinet'],
  [/מזנון/, 'sideboard'],
  [/שיד/, 'chest of drawers'],
  [/כוננית|מדפים/, 'shelf'],
  [/ארו/, 'cabinet'],
  [/מתלה/, 'clothes rack'],
  [/מנור|תאורה/, 'lamp'],
]
export function catalogSubject(category: string | null | undefined): string | null {
  const c = (category ?? '').trim()
  if (!c) return null
  for (const [re, en] of SUBJECTS) if (re.test(c)) return en
  return null
}

/** Shop props that must never stay in a catalog photo. */
export const CATALOG_NEGATIVE = 'vase, plant, flower, sign, card, price tag, label, decoration, miniature'

/**
 * Catalog looks. `current` = the soft cut-out shadow (Nov–Dec 2026). `shadow` =
 * the same edit with Photoroom's newer shadow model at fixed values, a little
 * stronger, so every product stands on the floor the same way: PRODUCTION
 * (yuval 2026-12-26, after the preview: "keep today's look, a bit stronger
 * shadow, do not remove items"). `focused` / `grounded` add text-guided
 * segmentation to keep only the item named by its category; Photoroom's preview
 * feature broke the furniture itself in 5 of 6 samples (erased a drawer front,
 * cut legs, left debris), so they stay for previews only, never production.
 */
export type CatalogLook = 'current' | 'shadow' | 'focused' | 'grounded'
export const CATALOG_LOOKS: readonly CatalogLook[] = ['current', 'shadow', 'focused', 'grounded']
export const PRODUCTION_LOOK: CatalogLook = 'shadow'
/** The header the newer shadow model needs (docs.photoroom.com AI Shadows, read 2026-12-26). */
export const SHADOW_MODEL_HEADER = { 'pr-ai-shadows-model-version': '2026-04-15' } as const

/** Fixed values, so the shadow is the same on every product (all five overrides = deterministic, per the docs). */
const FIXED_SHADOW: Record<string, string> = {
  'shadow.mode': 'ai.auto-with-overrides',
  'shadow.softnessOverride': '0.4',
  'shadow.intensityOverride': '0.65',
  'shadow.spreadOverride': 'short',
  'shadow.directionOverride': 'behind',
  'shadow.subjectPoseOverride': 'upright',
}

export function catalogLookFields(look: CatalogLook, opts: { background?: string; lighting?: boolean; subject?: string | null } = {}): { fields: Record<string, string>; headers: Record<string, string> } {
  const fields = catalogEditFields(opts)
  if (look === 'current') return { fields, headers: {} }
  if (look === 'shadow') return { fields: { ...fields, ...FIXED_SHADOW }, headers: { ...SHADOW_MODEL_HEADER } }
  if (opts.subject) fields['segmentation.prompt'] = opts.subject
  fields['segmentation.negativePrompt'] = CATALOG_NEGATIVE
  fields.padding = '0.08'
  if (look === 'focused') return { fields, headers: {} }
  return { fields: { ...fields, ...FIXED_SHADOW }, headers: { ...SHADOW_MODEL_HEADER } }
}

/**
 * The Photoroom v2/edit fields (docs.photoroom.com, image editing API, read
 * 2026-11-06). Only operations that work AROUND the product. 4:5 because the
 * website's shop cards are 4:5 with object-cover: a square would be cropped.
 * `lighting` is dropped on retry when Photoroom refuses it (relight is limited
 * to 3500px images).
 */
export function catalogEditFields(opts: { background?: string; lighting?: boolean } = {}): Record<string, string> {
  const bg = (opts.background ?? '').replace(/^#/, '')
  const fields: Record<string, string> = {
    removeBackground: 'true',
    'background.color': /^[0-9a-f]{6}$/i.test(bg) ? bg.toUpperCase() : 'F6F1E4',
    padding: '0.1',
    outputSize: '1600x2000',
    'shadow.mode': 'ai.soft',
    'export.format': 'jpeg',
  }
  if (opts.lighting !== false) fields['lighting.mode'] = 'ai.preserve-hue-and-saturation'
  return fields
}
