/**
 * Photo angles: a second-hand piece is trusted when a buyer can see it from
 * every side, wear included (yuval, 2026-12-26). The main photo is the FRONT
 * (it is `photoUrl`, and the only photo Photoroom edits). The other angles are
 * `extraPhotos`, untouched originals, each labelled by a fragment on its link:
 * `https://…/x.jpg#angle=wear`. A fragment never reaches the server, so the link
 * loads as it is, the website gets the label with the gallery it already
 * receives (`websitePhotos`), and no column or migration is needed on either
 * side. The website reads it in `src/lib/productPhotos.ts`; keep the two lists equal.
 *
 * Only the main photo is ever required. Nothing here makes, fills in or edits a
 * photo: every angle is a real photo someone took of the real item.
 * Pure, tested in tests/unit/angles.test.ts.
 */

export const ANGLES = ['side', 'back', 'inside', 'detail', 'wear'] as const
export type Angle = (typeof ANGLES)[number]

export const ANGLE_LABEL_HE: Record<Angle, string> = {
  side: 'מהצד',
  back: 'מאחור',
  inside: 'מבפנים',
  detail: 'החומר מקרוב',
  wear: 'סימני שימוש',
}
export const ANGLE_LABEL: Record<Angle, string> = {
  side: 'Side',
  back: 'Back',
  inside: 'Inside',
  detail: 'Material close-up',
  wear: 'Wear',
}
/** One line under each button: what to photograph. */
export const ANGLE_HINT_HE: Record<Angle, string> = {
  side: 'מזווית של 45°, כל הצד נראה',
  back: 'הגב או הצד הפנימי של הרהיט',
  inside: 'מגירות, דלתות או מדפים פתוחים',
  detail: 'קרוב: עץ, בד או ידית',
  wear: 'כל שריטה, כתם או פגם',
}
export const ANGLE_HINT: Record<Angle, string> = {
  side: 'At 45°, the whole side in view',
  back: 'The back or underside',
  inside: 'Drawers, doors or shelves open',
  detail: 'Close: wood, fabric or handle',
  wear: 'Every scratch, stain or flaw',
}

/** Most photos a piece keeps besides the main one (the form's and the website's limit is higher). */
export const MAX_EXTRA_PHOTOS = 12

/**
 * "Enough angles" for the catch-up list: a side and a back view, plus either a
 * close-up or a wear photo. `inside` is not asked of every piece (a chair has none).
 */
export const CORE_ANGLES: readonly Angle[] = ['side', 'back']

const FRAGMENT = /#angle=([a-z]+)$/

/** The angle a photo link is labelled with, or null (an unlabelled extra photo). */
export function photoAngle(link: string | null | undefined): Angle | null {
  const m = FRAGMENT.exec(link ?? '')
  return m && (ANGLES as readonly string[]).includes(m[1]!) ? (m[1] as Angle) : null
}

/** The link without its label. */
export function untagged(link: string): string {
  const hash = link.indexOf('#')
  return hash === -1 ? link : link.slice(0, hash)
}

/** The link labelled with `angle` (null takes the label off). Any older fragment is replaced. */
export function tagPhoto(link: string, angle: Angle | null): string {
  const bare = untagged(link)
  return angle ? `${bare}#angle=${angle}` : bare
}

/** Labelled angles first, in ANGLES order, then unlabelled photos in the order they were added. */
export function sortByAngle(links: readonly string[]): string[] {
  const rank = (l: string) => {
    const a = photoAngle(l)
    return a ? ANGLES.indexOf(a) : ANGLES.length
  }
  return links.map((l, i) => ({ l, i })).sort((x, y) => rank(x.l) - rank(y.l) || x.i - y.i).map((x) => x.l)
}

export type AngleCoverage = {
  /** Angles that have a photo. */
  have: Angle[]
  /** Angles of CORE_ANGLES still missing, plus "detail or wear" when neither is there. */
  missing: Angle[]
  /** Extra photos without a label (they still count as photos of the piece). */
  unlabelled: number
  /** Every photo, the main one included. */
  photos: number
  complete: boolean
}

export function angleCoverage(item: { photoUrl?: string | null; extraPhotos?: readonly string[] | null }): AngleCoverage {
  const extras = (item.extraPhotos ?? []).filter(Boolean)
  const have = ANGLES.filter((a) => extras.some((l) => photoAngle(l) === a))
  const missing: Angle[] = CORE_ANGLES.filter((a) => !have.includes(a))
  if (!have.includes('detail') && !have.includes('wear')) missing.push('detail')
  return {
    have,
    missing,
    unlabelled: extras.filter((l) => !photoAngle(l)).length,
    photos: extras.length + (item.photoUrl ? 1 : 0),
    complete: !!item.photoUrl && missing.length === 0,
  }
}

/**
 * The catch-up list: pieces a buyer can still buy that lack angles, the most
 * valuable first (a ₪2,000 sofa with one photo matters more than a ₪40 lamp),
 * pieces already on the website before the rest at the same price.
 */
export function missingAngles<T extends { id: string; status: string; quantity: number; priceMinor: number | null; photoUrl?: string | null; extraPhotos?: readonly string[] | null; websiteProductId?: number | null; websiteWanted?: boolean | null }>(
  items: readonly T[],
  available: readonly string[],
): { item: T; coverage: AngleCoverage; online: boolean }[] {
  return items
    .filter((i) => available.includes(i.status) && i.quantity > 0)
    .map((item) => ({ item, coverage: angleCoverage(item), online: item.websiteProductId != null || item.websiteWanted === true }))
    .filter((r) => !r.coverage.complete)
    .sort((a, b) => Number(b.online) - Number(a.online) || (b.item.priceMinor ?? 0) - (a.item.priceMinor ?? 0) || a.coverage.photos - b.coverage.photos)
}
