import { DIMENSION_KEYS, DIMENSION_LABELS, cleanMeasure, parseDimensions } from './dimensions'

/**
 * Label formats, pure and client-safe. One place for every size, so the
 * page, the print rule, the queue and the tests agree.
 *
 * - `roll`: one 62 × 40 mm label per page, for a Brother QL label printer
 *   (DK 62 mm continuous roll, cut at 40 mm).
 * - `sheet`: A4 sticker sheets, several labels per page. The sizes are the
 *   common Israeli/European stationery sheets (24, 21 and 14 per page); the
 *   page is printed at 100% with no margins and each label is placed by its
 *   exact millimetre position.
 *
 * The barcode and QR carry only the item's code (and its link), never the
 * price: a printed barcode then stays right after a price change, and the
 * scan always reads the live price from the system.
 */
export const LABEL_ROLL = { widthMm: 62, heightMm: 40 } as const

/**
 * Which codes a label carries (yuval, 2026-12-26: scanning with the phone camera for now, so QR only; the freed
 * space goes to the price). Both hold only the item's code/link, never the price. If a USB/Bluetooth 1D scanner
 * is bought, set `barcode: true` and the Code 128 strip comes back under the text. Labels already printed with
 * both keep scanning either way: the scan code accepts the QR link and the code.
 */
export const LABEL_CODES = { qr: true, barcode: false } as const

/**
 * Price font size (pt) that fits `chars` characters into `widthMm`, capped at `maxPt`. Heebo/system digits are
 * about 0.6 em wide, and 1 pt = 0.3528 mm.
 */
export function priceFontPt(chars: number, widthMm: number, maxPt: number): number {
  const fit = widthMm / (Math.max(1, chars) * 0.6 * 0.3528)
  return Math.max(10, Math.min(maxPt, Math.floor(fit)))
}

export interface SheetLayout {
  id: SheetLayoutId
  /** What the box of stickers says, so staff can match it. */
  name: string
  cols: number
  rows: number
  widthMm: number
  heightMm: number
  /** Page margins and the gap between labels (mm). */
  topMm: number
  leftMm: number
  gapXMm: number
  gapYMm: number
}

export type SheetLayoutId = '24' | '21' | '14'

export const SHEET_LAYOUTS: Record<SheetLayoutId, SheetLayout> = {
  '24': { id: '24', name: '24 בדף · 70×37 מ״מ', cols: 3, rows: 8, widthMm: 70, heightMm: 37, topMm: 0.5, leftMm: 0, gapXMm: 0, gapYMm: 0 },
  '21': { id: '21', name: '21 בדף · 70×42.3 מ״מ', cols: 3, rows: 7, widthMm: 70, heightMm: 42.3, topMm: 0.4, leftMm: 0, gapXMm: 0, gapYMm: 0 },
  '14': { id: '14', name: '14 בדף · 99.1×38.1 מ״מ', cols: 2, rows: 7, widthMm: 99.1, heightMm: 38.1, topMm: 15.15, leftMm: 4.65, gapXMm: 2.5, gapYMm: 0 },
}

export const DEFAULT_SHEET: SheetLayoutId = '24'

export type LabelFormat = 'sheet' | 'roll'

/** `?format=`: an A4 sticker sheet by default (no label printer needed), the label printer only when asked. */
export const labelFormat = (raw: string | string[] | undefined): LabelFormat => (raw === 'roll' ? 'roll' : 'sheet')

export const sheetLayout = (raw: string | string[] | undefined): SheetLayout => SHEET_LAYOUTS[(typeof raw === 'string' && raw in SHEET_LAYOUTS ? raw : DEFAULT_SHEET) as SheetLayoutId]

export const capacity = (l: SheetLayout) => l.cols * l.rows

/** The first free position on a partly used sheet, 1-based, clamped to the sheet. */
export function clampStart(raw: unknown, l: SheetLayout): number {
  const n = Math.floor(Number(raw))
  return Number.isFinite(n) && n >= 1 && n <= capacity(l) ? n : 1
}

/** How many labels still fit on the current sheet when printing starts at `start`. */
export const freeSlots = (l: SheetLayout, start: number) => capacity(l) - clampStart(start, l) + 1

export interface Placed<T> {
  item: T
  page: number
  /** 0-based slot on its page, reading order (row by row). */
  slot: number
  topMm: number
  leftMm: number
}

/**
 * Where each label goes: the first page starts at `start` (positions before
 * it are already used), the following pages start at slot 1.
 */
export function placeOnSheets<T>(items: readonly T[], l: SheetLayout, start: number): Placed<T>[] {
  const cap = capacity(l)
  const first = clampStart(start, l) - 1
  return items.map((item, k) => {
    const abs = first + k
    const page = Math.floor(abs / cap)
    const slot = abs % cap
    const row = Math.floor(slot / l.cols)
    const col = slot % l.cols
    return { item, page, slot, topMm: l.topMm + row * (l.heightMm + l.gapYMm), leftMm: l.leftMm + col * (l.widthMm + l.gapXMm) }
  })
}

/** After printing `count` labels from `start`, the position the sheet in the printer starts at next (a full sheet = a new one). */
export function nextStart(l: SheetLayout, start: number, count: number): number {
  const used = (clampStart(start, l) - 1 + count) % capacity(l)
  return used + 1
}

/** The measurements as one short line for a label ("אורך 120 · רוחב 80 · גובה 75 ס״מ"), or the free text when not labelled. */
export function labelDimensions(text: string | null | undefined): string | null {
  const d = parseDimensions(text)
  const parts = DIMENSION_KEYS.flatMap((k) => (cleanMeasure(d[k]) ? [`${DIMENSION_LABELS[k].he} ${cleanMeasure(d[k])}`] : []))
  const line = parts.length ? `${parts.join(' · ')} ס״מ` : d.note
  return line ? line.slice(0, 80) : null
}
