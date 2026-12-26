import 'server-only'
import type { Item } from '@/lib/ops/types'
import { labelUrl, qrSvg } from '@/lib/inventory/qr'
import { barcodeSvg, isEncodable } from '@/lib/inventory/barcode'
import { formatAgorot } from '@/lib/money'
import { LABEL_CODES, LABEL_ROLL, capacity, labelDimensions, placeOnSheets, priceFontPt, type SheetLayout } from '@/lib/inventory/label'

/**
 * The printable labels, shared by /inventory/labels and /shop/labels.
 * Every label: the price (largest), the code, the name, the measurements and
 * a QR (the phone camera opens the item; `LABEL_CODES.barcode` adds a Code 128
 * strip for a USB/Bluetooth 1D scanner). The barcode and QR carry only the code and
 * the item's link, never the price, so a price change never makes a printed
 * barcode wrong; the scan reads the live price.
 *
 * - `sheet`: A4 sticker sheets, several labels per page, each placed at its
 *   exact millimetre position; `start` skips positions already used.
 * - `roll`: one 62 × 40 mm label per page, for a label printer.
 * Pure black: a thermal printer has no grey, and grey bars can print dithered.
 */
interface Rendered {
  i: Item
  qr: string
  bars: string | null
}

const fill = (svg: string) => svg.replace('<svg ', '<svg width="100%" height="100%" ')

function priceText(i: Item, lang: 'en' | 'he') {
  return i.priceMinor != null ? formatAgorot(i.priceMinor, { whole: i.priceMinor % 100 === 0 }) : lang === 'he' ? 'ללא מחיר' : 'No price'
}

function LabelFace({ r, lang, widthMm, heightMm }: { r: Rendered; lang: 'en' | 'he'; widthMm: number; heightMm: number }) {
  return r.bars ? <WithBarcode r={r} lang={lang} widthMm={widthMm} heightMm={heightMm} /> : <QrOnly r={r} lang={lang} widthMm={widthMm} heightMm={heightMm} />
}

/** QR only: a big QR on one side (easier for a phone camera), and the price as large as the rest of the label allows. */
function QrOnly({ r, lang, widthMm, heightMm }: { r: Rendered; lang: 'en' | 'he'; widthMm: number; heightMm: number }) {
  const { i, qr } = r
  const dims = labelDimensions(i.dimensions)
  const padY = 1.6
  const padX = 2.2
  const gap = 2
  const qrMm = Math.min(heightMm - 2 * padY, widthMm * 0.4)
  const textMm = widthMm - 2 * padX - gap - qrMm
  const price = priceText(i, lang)
  const pricePt = i.priceMinor != null ? priceFontPt(price.length, textMm, 28) : 10
  return (
    <div dir="ltr" className="flex h-full w-full items-center overflow-hidden bg-white text-black" style={{ padding: `${padY}mm ${padX}mm`, gap: `${gap}mm`, boxSizing: 'border-box', width: `${widthMm}mm`, height: `${heightMm}mm` }}>
      <div className="flex h-full min-w-0 flex-1 flex-col justify-center" style={{ gap: '0.8mm' }}>
        <p className="whitespace-nowrap font-extrabold leading-none" style={{ fontSize: `${pricePt}pt` }}>{price}</p>
        <p className="font-mono font-bold leading-tight" style={{ fontSize: '10pt' }}>{i.sku}</p>
        <p dir="rtl" className="line-clamp-2 font-semibold leading-tight" style={{ fontSize: '8pt' }}>{i.title}</p>
        {dims ? <p dir="rtl" className="truncate leading-tight" style={{ fontSize: '6.5pt' }}>{dims}</p> : null}
      </div>
      <div className="shrink-0" style={{ width: `${qrMm}mm`, height: `${qrMm}mm` }} aria-label={`QR ${i.sku}`} dangerouslySetInnerHTML={{ __html: fill(qr) }} />
    </div>
  )
}

/** With a Code 128 strip for a 1D scanner (`LABEL_CODES.barcode`): price + small QR on top, the strip below. */
function WithBarcode({ r, lang, widthMm, heightMm }: { r: Rendered; lang: 'en' | 'he'; widthMm: number; heightMm: number }) {
  const { i, qr, bars } = r
  const dims = labelDimensions(i.dimensions)
  const qrMm = Math.min(14, heightMm * 0.36)
  return (
    <div dir="ltr" className="flex h-full w-full flex-col overflow-hidden bg-white text-black" style={{ padding: '1.6mm 2.2mm', gap: '0.5mm', boxSizing: 'border-box', width: `${widthMm}mm`, height: `${heightMm}mm` }}>
      <div className="flex items-start justify-between" style={{ gap: '2mm' }}>
        <div className="flex min-w-0 flex-col">
          <p className="whitespace-nowrap font-extrabold leading-none" style={{ fontSize: i.priceMinor != null ? '18pt' : '10pt' }}>{priceText(i, lang)}</p>
          <p className="font-mono font-bold leading-tight" style={{ fontSize: '10pt', marginTop: '0.8mm' }}>{i.sku}</p>
        </div>
        <div className="shrink-0" style={{ width: `${qrMm}mm`, height: `${qrMm}mm` }} aria-label={`QR ${i.sku}`} dangerouslySetInnerHTML={{ __html: fill(qr) }} />
      </div>
      <p dir="rtl" className="truncate font-semibold leading-tight" style={{ fontSize: '8pt' }}>{i.title}</p>
      {dims ? <p dir="rtl" className="truncate leading-tight" style={{ fontSize: '6.5pt' }}>{dims}</p> : null}
      <div className="min-h-0 w-full flex-1" aria-label={lang === 'he' ? `ברקוד ${i.sku}` : `Barcode ${i.sku}`} dangerouslySetInnerHTML={{ __html: fill(bars!) }} />
    </div>
  )
}

export async function LabelSheet({ items, lang = 'en', format = 'sheet', layout, start = 1 }: { items: Item[]; lang?: 'en' | 'he'; format?: 'sheet' | 'roll'; layout: SheetLayout; start?: number }) {
  const rendered: Rendered[] = await Promise.all(items.map(async (i) => ({ i, qr: await qrSvg(labelUrl(i.sku, i.id), { dark: '#000000' }), bars: LABEL_CODES.barcode && isEncodable(i.sku) ? barcodeSvg(i.sku) : null })))

  if (format === 'roll') {
    const { widthMm: w, heightMm: h } = LABEL_ROLL
    return (
      <>
        {/* Only this page prints at label size; the rest of the app keeps its own paper. */}
        <style>{`@media print { @page { size: ${w}mm ${h}mm; margin: 0 } html, body, [data-shop] { background: #fff !important; min-height: 0 !important } .jas-label { break-after: page; border: 0 !important; margin: 0 !important } .jas-label:last-child { break-after: auto } }`}</style>
        <div className="flex flex-wrap gap-3 print:block">
          {rendered.map((r) => (
            <div key={r.i.id} className="jas-label border border-line" style={{ width: `${w}mm`, height: `${h}mm` }}>
              <LabelFace r={r} lang={lang} widthMm={w} heightMm={h} />
            </div>
          ))}
        </div>
      </>
    )
  }

  const placed = placeOnSheets(rendered, layout, start)
  const pages = Math.max(1, (placed.at(-1)?.page ?? 0) + 1)
  const cap = capacity(layout)
  return (
    <>
      <style>{`@media print { @page { size: A4; margin: 0 } html, body, [data-shop] { background: #fff !important; min-height: 0 !important } .jas-sheet { break-after: page; box-shadow: none !important; margin: 0 !important; border: 0 !important } .jas-sheet:last-child { break-after: auto } .jas-slot-guide { display: none !important } .jas-sheet-wrap { overflow: visible !important; padding: 0 !important; gap: 0 !important } .jas-sheet { height: 296.8mm !important; overflow: hidden } }`}</style>
      <div className="jas-sheet-wrap flex flex-col gap-4 overflow-x-auto pb-2 print:block">
        {Array.from({ length: pages }, (_, p) => (
          <div key={p} className="jas-sheet relative shrink-0 bg-white shadow-card" style={{ width: '210mm', height: '297mm' }}>
            {/* On screen only: every position on the sheet, so the used ones can be matched to the paper. */}
            {Array.from({ length: cap }, (_, s) => {
              const row = Math.floor(s / layout.cols)
              const col = s % layout.cols
              return <div key={s} className="jas-slot-guide absolute border border-dashed border-line/70" style={{ top: `${layout.topMm + row * (layout.heightMm + layout.gapYMm)}mm`, left: `${layout.leftMm + col * (layout.widthMm + layout.gapXMm)}mm`, width: `${layout.widthMm}mm`, height: `${layout.heightMm}mm` }} />
            })}
            {placed.filter((x) => x.page === p).map((x) => (
              <div key={x.item.i.id} className="absolute" style={{ top: `${x.topMm}mm`, left: `${x.leftMm}mm`, width: `${layout.widthMm}mm`, height: `${layout.heightMm}mm` }}>
                <LabelFace r={x.item} lang={lang} widthMm={layout.widthMm} heightMm={layout.heightMm} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  )
}
