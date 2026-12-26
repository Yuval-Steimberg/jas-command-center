import { NextResponse } from 'next/server'
import { cronDenied } from '../guard'
import { previewCatalogLooks } from '@/lib/inventory/service'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Catalog photo looks side by side for up to 4 items (`?skus=JAS-0330,JAS-0328`),
 * so the owner can choose one before the backlog is spent. Changes no item:
 * the edited files are stored and their public links returned (product photos,
 * already public on the website). Called by .github/workflows/catalog-preview.yml.
 */
export async function GET(req: Request) {
  const denied = cronDenied(req)
  if (denied) return denied
  const skus = (new URL(req.url).searchParams.get('skus') ?? '').split(',').map((s) => s.trim().toUpperCase()).filter((s) => /^JAS-\d{4,6}$/.test(s))
  if (!skus.length) return NextResponse.json({ error: 'skus=JAS-0001,… (up to 4)' }, { status: 400 })
  const items = await previewCatalogLooks(skus)
  return NextResponse.json({ ok: true, items }, { headers: { 'Cache-Control': 'no-store' } })
}
