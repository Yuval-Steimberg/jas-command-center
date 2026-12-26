import { describe, expect, it } from 'vitest'
import { fromHebrewLayout, itemIdInLink, looksLikeCode, matchScan } from '@/lib/inventory/scan-code'
import { isScanBurst } from '@/lib/inventory/scan-input'

const ID = '0b6f6a6e-1c2d-4e5f-8a9b-0c1d2e3f4a5b'
const items = [
  { id: ID, sku: 'JAS-0137', previousSku: 'JAS-000002' },
  { id: '11111111-2222-4333-8444-555555555555', sku: 'JAS-0042', previousSku: null },
]

describe('fromHebrewLayout', () => {
  it('turns the keys of a scan typed on a Hebrew keyboard back into English', () => {
    // "jas-0137" typed with the keyboard on Hebrew.
    expect(fromHebrewLayout('חשד-0137')).toBe('jas-0137')
  })
  it('restores a label link, whose "/" and "." sit on other keys in Hebrew', () => {
    const typed = [...`https://cc.example/inventory/${ID}`].map((c) => ({ h: 'י', t: 'א', p: 'פ', s: 'ד', ':': ':', '/': '.', '.': 'ץ', c: 'ב', e: 'ק', x: 'ס', a: 'ש', m: 'צ', l: 'ך', i: 'ן', n: 'מ', v: 'ה', o: 'ם', r: 'ר', y: 'ט', b: 'נ', f: 'כ', d: 'ג' } as Record<string, string>)[c] ?? c).join('')
    expect(fromHebrewLayout(typed)).toBe(`https://cc.example/inventory/${ID}`)
  })
  it('leaves text with no Hebrew letter alone', () => {
    expect(fromHebrewLayout('JAS-0137')).toBe('JAS-0137')
    expect(fromHebrewLayout('a/b.c')).toBe('a/b.c')
  })
})

describe('matchScan', () => {
  it('finds an item by its code, in any form a person or scanner gives it', () => {
    for (const s of ['JAS-0137', 'jas-0137', 'JAS0137', '137', ' 0137 ', 'חשד-0137']) expect(matchScan(s, items)?.sku).toBe('JAS-0137')
  })
  it('finds an item by the code it had before it was renumbered', () => {
    expect(matchScan('JAS-000002', items)?.sku).toBe('JAS-0137')
  })
  it('finds an item by its label QR link', () => {
    expect(matchScan(`https://cc.example/inventory/${ID}`, items)?.sku).toBe('JAS-0137')
    expect(matchScan(`https://cc.example/shop/items/${ID.toUpperCase()}`, items)?.sku).toBe('JAS-0137')
  })
  it('never guesses: an unknown code or a link to another item is no match', () => {
    expect(matchScan('JAS-0999', items)).toBeNull()
    expect(matchScan('13', items)).toBeNull()
    expect(matchScan('https://cc.example/inventory/99999999-2222-4333-8444-555555555555', items)).toBeNull()
    expect(matchScan('', items)).toBeNull()
    expect(matchScan('כיסא', items)).toBeNull()
  })
})

describe('looksLikeCode', () => {
  it('tells a code from a word', () => {
    expect(looksLikeCode('JAS-0137')).toBe(true)
    expect(looksLikeCode('137')).toBe(true)
    expect(looksLikeCode('חשד-0137')).toBe(true)
    expect(looksLikeCode(`https://x.y/shop/items/${ID}`)).toBe(true)
    expect(looksLikeCode('כיסא עץ')).toBe(false)
    expect(looksLikeCode('chair')).toBe(false)
  })
  it('itemIdInLink reads only a real id', () => {
    expect(itemIdInLink(`/inventory/${ID}`)).toBe(ID)
    expect(itemIdInLink('/inventory/abc')).toBeNull()
  })
})

describe('isScanBurst', () => {
  const at = (gap: number, n: number) => Array.from({ length: n }, (_, k) => 1000 + k * gap)
  it('a scanner: a whole code a few ms per key', () => {
    expect(isScanBurst('JAS-0137', at(8, 8))).toBe(true)
  })
  it('a person typing is not a scan', () => {
    expect(isScanBurst('JAS-0137', at(120, 8))).toBe(false)
  })
  it('too short, or keys and times out of step, is not a scan', () => {
    expect(isScanBurst('JA', at(5, 2))).toBe(false)
    expect(isScanBurst('JAS-0137', at(5, 3))).toBe(false)
  })
})

import { SHEET_LAYOUTS, capacity, clampStart, freeSlots, labelDimensions, labelFormat, nextStart, placeOnSheets, sheetLayout } from '@/lib/inventory/label'

describe('A4 sticker sheets', () => {
  const l24 = SHEET_LAYOUTS['24']
  it('every layout fits on A4 (210 × 297 mm)', () => {
    for (const l of Object.values(SHEET_LAYOUTS)) {
      expect(l.leftMm * 2 + l.cols * l.widthMm + (l.cols - 1) * l.gapXMm).toBeLessThanOrEqual(210.01)
      expect(l.topMm + l.rows * l.heightMm + (l.rows - 1) * l.gapYMm).toBeLessThanOrEqual(297.01)
    }
  })
  it('places labels row by row from the start position, then on new pages', () => {
    const p = placeOnSheets(['a', 'b', 'c'], l24, 23)
    expect(p.map((x) => [x.page, x.slot])).toEqual([[0, 22], [0, 23], [1, 0]])
    expect(p[0]).toMatchObject({ topMm: 0.5 + 7 * 37, leftMm: 70 })
    expect(p[2]).toMatchObject({ topMm: 0.5, leftMm: 0 })
  })
  it('counts free positions and where the next sheet starts', () => {
    expect(capacity(l24)).toBe(24)
    expect(freeSlots(l24, 1)).toBe(24)
    expect(freeSlots(l24, 20)).toBe(5)
    expect(nextStart(l24, 1, 5)).toBe(6)
    expect(nextStart(l24, 20, 5)).toBe(1) // the sheet is used up: a fresh one
    expect(nextStart(l24, 20, 7)).toBe(3) // 5 on this sheet, 2 on the next
  })
  it('refuses a start outside the sheet, and reads the URL safely', () => {
    expect(clampStart('0', l24)).toBe(1)
    expect(clampStart('25', l24)).toBe(1)
    expect(clampStart('abc', l24)).toBe(1)
    expect(clampStart('7', l24)).toBe(7)
    expect(sheetLayout('nope').id).toBe('24')
    expect(sheetLayout('14').id).toBe('14')
    expect(labelFormat(undefined)).toBe('sheet')
    expect(labelFormat('roll')).toBe('roll')
  })
  it('writes the measurements as one short line', () => {
    expect(labelDimensions('אורך 120 · רוחב 80 · גובה 75 ס״מ')).toBe('אורך 120 · רוחב 80 · גובה 75 ס״מ')
    expect(labelDimensions('120x60')).toBe('120x60')
    expect(labelDimensions(null)).toBeNull()
  })
})

describe('short label link (HTTPS://…/I/JAS-0218)', () => {
  const items = [{ id: '11111111-1111-1111-1111-111111111111', sku: 'JAS-0218' }]
  it('reads the code out of the link', async () => {
    const { codeInLink, looksLikeCode } = await import('@/lib/inventory/scan-code')
    expect(codeInLink('HTTPS://JAS-COMMAND-CENTER.VERCEL.APP/I/JAS-0218')).toBe('JAS-0218')
    expect(codeInLink('https://x.app/i/jas-0218/')).toBe('JAS-0218')
    expect(codeInLink('JAS-0218')).toBeNull()
    expect(looksLikeCode('HTTPS://JAS-COMMAND-CENTER.VERCEL.APP/I/JAS-0218')).toBe(true)
  })
  it('matches the item at the till and in the count', async () => {
    const { matchScan } = await import('@/lib/inventory/scan-code')
    expect(matchScan('HTTPS://JAS-COMMAND-CENTER.VERCEL.APP/I/JAS-0218', items)?.sku).toBe('JAS-0218')
    expect(matchScan('HTTPS://JAS-COMMAND-CENTER.VERCEL.APP/I/JAS-0219', items)).toBeNull()
  })
  it('the portal scan treats it as a code', async () => {
    const { classifyScan } = await import('@/lib/portal/today')
    expect(classifyScan('HTTPS://JAS-COMMAND-CENTER.VERCEL.APP/I/JAS-0218')).toEqual({ kind: 'sku', code: 'JAS-0218' })
  })
})

describe('queueSheets', () => {
  it('counts the sheet in the printer plus fresh ones', async () => {
    const { queueSheets } = await import('@/lib/inventory/label-queue')
    const q = (n: number, start: number) => ({ ids: Array.from({ length: n }, (_, i) => String(i)), layout: '24' as const, start })
    expect(queueSheets(q(10, 1))).toBe(1)
    expect(queueSheets(q(24, 1))).toBe(1)
    expect(queueSheets(q(134, 1))).toBe(6)
    expect(queueSheets(q(134, 20))).toBe(7)
  })
})
