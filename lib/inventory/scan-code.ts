/**
 * What a scanner typed, turned back into a code we can look up. Pure and
 * client-safe: the checkout runs it in the browser on every scan, the scan
 * pages run it on the server.
 *
 * A USB / Bluetooth scanner is a keyboard. It sends KEYS, not letters, so on
 * a computer whose keyboard is switched to Hebrew "jas-0137" arrives as
 * "חשד-0137" and a label link's "/" arrives as ".". `fromHebrewLayout` maps
 * every key of the Israeli layout (SI-1452) back to the English letter on the
 * same key. It only runs when the text holds a Hebrew letter: a code never
 * does, so real Hebrew typed into a search box is the only other case, and
 * that never matches a code anyway.
 */

import { skuCandidates } from './model'

/** Hebrew-layout character → the key's English (unshifted) character. */
const HE_TO_EN: Record<string, string> = {
  '/': 'q', "'": 'w', 'ק': 'e', 'ר': 'r', 'א': 't', 'ט': 'y', 'ו': 'u', 'ן': 'i', 'ם': 'o', 'פ': 'p',
  'ש': 'a', 'ד': 's', 'ג': 'd', 'כ': 'f', 'ע': 'g', 'י': 'h', 'ח': 'j', 'ל': 'k', 'ך': 'l', 'ף': ';', ',': "'",
  'ז': 'z', 'ס': 'x', 'ב': 'c', 'ה': 'v', 'נ': 'b', 'מ': 'n', 'צ': 'm', 'ת': ',', 'ץ': '.', '.': '/',
}

const HEBREW = /[\u05d0-\u05ea]/

export function fromHebrewLayout(raw: string): string {
  if (!HEBREW.test(raw)) return raw
  return [...raw].map((c) => HE_TO_EN[c] ?? c).join('')
}

const UUID_IN_LINK = /\/(?:inventory|shop\/items)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i

/** The item id in a label's QR link (…/inventory/<id> or …/shop/items/<id>), if the text is one. */
export function itemIdInLink(text: string): string | null {
  return UUID_IN_LINK.exec(text)?.[1]?.toLowerCase() ?? null
}

const CODE_IN_LINK = /\/I\/([A-Z0-9-]{1,24})\/?$/i

/** The item code in a label's short QR link (HTTPS://…/I/JAS-0218), if the text is one. */
export function codeInLink(text: string): string | null {
  return CODE_IN_LINK.exec(text.trim())?.[1]?.toUpperCase() ?? null
}

export interface ScanTarget {
  id: string
  sku: string
  previousSku?: string | null
}

/**
 * The item a scan names, among `items`, or null. Matches the label link's id,
 * the code (JAS-0137, 137, jas0137), and the code an item had before it was
 * renumbered. Exact matches only: a scan must never pick "the closest" item.
 */
export function matchScan<T extends ScanTarget>(raw: string, items: readonly T[]): T | null {
  const text = fromHebrewLayout(raw.trim()).slice(0, 300)
  if (!text) return null
  const id = itemIdInLink(text)
  if (id) return items.find((i) => i.id.toLowerCase() === id) ?? null
  const wanted = new Set(skuCandidates(codeInLink(text) ?? text))
  return items.find((i) => wanted.has(i.sku.toUpperCase()) || (!!i.previousSku && wanted.has(i.previousSku.toUpperCase()))) ?? null
}

/** True when the text looks like a scanned code (not a word typed to search by name). */
export function looksLikeCode(raw: string): boolean {
  const text = fromHebrewLayout(raw.trim())
  return !!itemIdInLink(text) || !!codeInLink(text) || /^\s*(?:jas-?)?\d{1,6}\s*$/i.test(text)
}
