import 'server-only'
import QRCode from 'qrcode'
import { env } from '@/lib/env'

/** The URL a label's QR code opens: the item page (the scan page also accepts it). */
export const itemUrl = (id: string) => `${env().cc.appUrl}/inventory/${id}`

/**
 * What a printed label's QR holds: HTTPS://<app>/I/<code>, all capitals so the QR uses its compact
 * alphanumeric mode (version 3, 29 × 29, against version 5, 37 × 37 for the item-id link). Opens the item
 * through app/I/[code]; the scanners read the code out of it. Never the price. A code with other characters
 * falls back to the item link.
 */
export function labelUrl(sku: string, id: string): string {
  const code = sku.trim().toUpperCase()
  return /^[A-Z0-9-]{1,24}$/.test(code) ? `${env().cc.appUrl.toUpperCase()}/I/${code}` : itemUrl(id)
}

/** An inline SVG QR code, rendered on the server: no image host, works offline once printed. */
export async function qrSvg(text: string, { dark = '#333D36' }: { dark?: string } = {}): Promise<string> {
  return QRCode.toString(text, { type: 'svg', errorCorrectionLevel: 'M', margin: 1, color: { dark, light: '#FFFFFF' } })
}
