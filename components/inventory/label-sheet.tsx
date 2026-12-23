import 'server-only'
import type { Item } from '@/lib/ops/types'
import { itemUrl, qrSvg } from '@/lib/inventory/qr'
import { barcodeSvg, isEncodable } from '@/lib/inventory/barcode'
import { formatAgorot } from '@/lib/money'
import { LABEL_ROLL } from '@/lib/inventory/label'

/**
 * The printable labels, shared by /inventory/labels and /shop/labels.
 * Each label carries a QR (a phone camera opens the item) AND a Code 128
 * barcode of the code (what a USB/Bluetooth shop scanner reads).
 *
 * Two formats:
 * - `sheet`: a grid on ordinary paper (A4).
 * - `roll`: one 62 × 40 mm label per page, for a label printer (Brother QL,
 *   DK 62 mm roll). The price is the largest thing on it, as in any shop.
 *   Pure black: a thermal printer has no grey, and a grey QR or bar can
 *   print dithered and stop scanning.
 */
export async function LabelSheet({ items, lang = 'en', format = 'sheet' }: { items: Item[]; lang?: 'en' | 'he'; format?: 'sheet' | 'roll' }) {
  const roll = format === 'roll'
  const labels = await Promise.all(items.map(async (i) => ({ i, qr: await qrSvg(itemUrl(i.id), roll ? { dark: '#000000' } : {}), bars: isEncodable(i.sku) ? barcodeSvg(i.sku) : null })))
  const barcodeLabel = (sku: string) => (lang === 'he' ? `ברקוד ${sku}` : `Barcode ${sku}`)
  const fill = (svg: string) => svg.replace('<svg ', '<svg width="100%" height="100%" ')

  if (roll) {
    const { widthMm: w, heightMm: h } = LABEL_ROLL
    return (
      <>
        {/* Only this page prints at label size; the rest of the app keeps its own paper. */}
        <style>{`@media print { @page { size: ${w}mm ${h}mm; margin: 0 } html, body, [data-shop] { background: #fff !important; min-height: 0 !important } .jas-roll-label { break-after: page; border: 0 !important; margin: 0 !important; box-shadow: none !important } .jas-roll-label:last-child { break-after: auto } }`}</style>
        <div className="flex flex-wrap gap-3 print:block">
          {labels.map(({ i, qr, bars }) => (
            <div
              key={i.id}
              dir="ltr"
              className="jas-roll-label flex flex-col overflow-hidden border border-line bg-white text-black"
              style={{ width: `${w}mm`, height: `${h}mm`, padding: '1.8mm 2.2mm', gap: '0.8mm', boxSizing: 'border-box' }}
            >
              <div className="flex items-start justify-between" style={{ gap: '2mm' }}>
                <div className="flex min-w-0 flex-col">
                  <p className="font-extrabold leading-none" style={{ fontSize: i.priceMinor != null ? '19pt' : '11pt' }}>
                    {i.priceMinor != null ? formatAgorot(i.priceMinor, { whole: i.priceMinor % 100 === 0 }) : lang === 'he' ? 'ללא מחיר' : 'No price'}
                  </p>
                  <p className="font-mono font-bold leading-tight" style={{ fontSize: '10.5pt', marginTop: '1mm' }}>{i.sku}</p>
                </div>
                <div className="shrink-0" style={{ width: '14mm', height: '14mm' }} aria-label={`QR ${i.sku}`} dangerouslySetInnerHTML={{ __html: fill(qr) }} />
              </div>
              <p dir="rtl" className="truncate font-medium leading-tight" style={{ fontSize: '8pt' }}>{i.title}</p>
              {bars ? <div className="min-h-0 w-full flex-1" aria-label={barcodeLabel(i.sku)} dangerouslySetInnerHTML={{ __html: fill(bars) }} /> : null}
            </div>
          ))}
        </div>
      </>
    )
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 print:grid-cols-3 print:gap-2">
      {labels.map(({ i, qr, bars }) => (
        <div key={i.id} dir="ltr" className="flex break-inside-avoid flex-col gap-1 rounded-md border border-line bg-white p-2 text-forest">
          <div className="flex items-center gap-2">
            <div className="h-20 w-20 shrink-0" aria-label={`QR ${i.sku}`} dangerouslySetInnerHTML={{ __html: qr }} />
            <div className="min-w-0 text-xs">
              <p className="font-mono text-sm font-bold">{i.sku}</p>
              <p dir="auto" className="line-clamp-2">{i.title}</p>
              {i.priceMinor ? <p className="num text-lg font-bold">{formatAgorot(i.priceMinor)}</p> : null}
            </div>
          </div>
          {bars ? <div className="h-9 w-full" aria-label={barcodeLabel(i.sku)} dangerouslySetInnerHTML={{ __html: fill(bars) }} /> : null}
        </div>
      ))}
    </div>
  )
}
