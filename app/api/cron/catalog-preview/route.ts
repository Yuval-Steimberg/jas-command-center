import { NextResponse } from 'next/server'
import { cronDenied } from '../guard'
import { SYSTEM_ACTOR } from '@/lib/sync/run'
import { checkExistingCatalogPhotos, previewCatalogLooks, resyncWebsitePhotos } from '@/lib/inventory/service'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Catalog photo looks side by side for up to 4 items (`?skus=JAS-0330,JAS-0328`),
 * so the owner can choose one before the backlog is spent. Changes no item:
 * the edited files are stored and their public links returned (product photos,
 * already public on the website). `&check=1` instead compares up to 8 existing
 * catalog photos with their originals (no Photoroom cost);
 * with `&apply=1` it acts on the answers (damaged → the original again, poor photo → marked for a retake).
 * `&resync=1` only sends up to 20 items' photos and labels to the website again. Called by .github/workflows/catalog-preview.yml.
 */
export async function GET(req: Request) {
  const denied = cronDenied(req)
  if (denied) return denied
  const params = new URL(req.url).searchParams
  const skus = (params.get('skus') ?? '').split(',').map((s) => s.trim().toUpperCase()).filter((s) => /^JAS-\d{4,6}$/.test(s))
  if (!skus.length) return NextResponse.json({ error: 'skus=JAS-0001,… (up to 4)' }, { status: 400 })
  if (params.get('resync') === '1') return NextResponse.json({ ok: true, resync: await resyncWebsitePhotos(skus) }, { headers: { 'Cache-Control': 'no-store' } })
  if (params.get('check') === '1') return NextResponse.json({ ok: true, checks: await checkExistingCatalogPhotos(skus, params.get('apply') === '1' ? { email: SYSTEM_ACTOR, name: 'Automation' } : undefined) }, { headers: { 'Cache-Control': 'no-store' } })
  const items = await previewCatalogLooks(skus)
  return NextResponse.json({ ok: true, items }, { headers: { 'Cache-Control': 'no-store' } })
}
