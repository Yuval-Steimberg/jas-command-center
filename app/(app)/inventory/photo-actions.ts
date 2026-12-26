'use server'

import { z } from 'zod'
import { requirePermission, type CurrentUser } from '@/lib/auth/session'
import { runAct } from '@/lib/ops/act'
import { editItem } from '@/lib/inventory/service'
import { MAX_EXTRA_PHOTOS } from '@/lib/inventory/angles'
import { syncPhotosInBackground } from '@/lib/inventory/publish-background'
import { audit } from '@/lib/audit/audit'
import { getOpsStore } from '@/lib/ops'
import { describePhoto, type PhotoAiError, type PhotoFields } from '@/lib/inventory/ai'
import { MAX_PHOTO_BYTES, PHOTO_TYPES, uploadInventoryPhoto } from '@/lib/inventory/photos'
import { isPhotoHash } from '@/lib/inventory/photo-hash'
import { findDuplicates, type DuplicateQuery, type DuplicateReason } from '@/lib/inventory/duplicates'
import type { ItemStatus } from '@/lib/ops/types'

/**
 * The photo half of intake (console and shop): store the photo, ask the AI
 * for suggested fields, and look for an item we may already have.
 * Nothing here creates or changes an item; the form is saved separately.
 */

async function user() {
  try {
    return await requirePermission('inventory:write')
  } catch {
    return null
  }
}

function fileOf(form: FormData): { ok: true; file: Blob; type: 'image/jpeg' | 'image/png' | 'image/webp' } | { ok: false; message: string } {
  const file = form.get('file')
  if (!(file instanceof Blob) || !PHOTO_TYPES.has(file.type)) return { ok: false, message: 'Choose a JPEG, PNG or WebP photo.' }
  if (file.size > MAX_PHOTO_BYTES) return { ok: false, message: 'The photo is still too large after resizing. Try a smaller one.' }
  return { ok: true, file, type: file.type as 'image/jpeg' | 'image/png' | 'image/webp' }
}

export async function uploadItemPhotoAction(form: FormData): Promise<{ ok: boolean; url?: string; message?: string }> {
  const u = await user()
  if (!u) return { ok: false, message: 'Your role cannot add item photos.' }
  const f = fileOf(form)
  if (!f.ok) return f
  try {
    const url = await uploadInventoryPhoto(await f.file.arrayBuffer(), f.type)
    await audit(u, { action: 'inventory.photo.upload', product: 'inventory', target: url.slice(-120), outcome: 'succeeded', detail: { bytes: f.file.size, type: f.type } })
    return { ok: true, url }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    await audit(u, { action: 'inventory.photo.upload', product: 'inventory', target: 'photo', outcome: 'failed', detail: { error: message } })
    return { ok: false, message: `Not uploaded: ${message}` }
  }
}

/** Audited as a request + outcome: the photo is sent to the model provider. */
export async function describeItemPhotoAction(form: FormData): Promise<{ ok: boolean; fields?: PhotoFields; code?: PhotoAiError; message?: string }> {
  const u = await user()
  if (!u) return { ok: false, message: 'Your role cannot add items.' }
  const f = fileOf(form)
  if (!f.ok) return f
  // The request row is written alongside the call, not before it (one ~600 ms round trip off the wait at the
  // counter). Nothing is written or changed here, so there is nothing for a failed audit to stop; it still fails the answer.
  const [, r] = await Promise.all([
    audit(u, { action: 'inventory.photo.describe', product: 'inventory', target: 'photo', outcome: 'requested', detail: { bytes: f.file.size } }),
    describePhoto(await f.file.arrayBuffer(), f.type),
  ])
  await audit(u, { action: 'inventory.photo.describe', product: 'inventory', target: 'photo', outcome: r.ok ? 'succeeded' : 'failed', detail: r.ok ? { category: r.fields.category } : { code: r.code, error: r.message.slice(0, 500) } })
  return r.ok ? { ok: true, fields: r.fields } : { ok: false, code: r.code }
}

export interface SimilarItem {
  id: string
  sku: string
  title: string
  photoUrl: string | null
  status: ItemStatus
  location: string | null
  /** Why it was shown: the photo looks the same, and/or the name and details agree. */
  reasons: DuplicateReason[]
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

/**
 * Items that may be the one being added: same-looking photo and/or the same
 * name and details (lib/inventory/duplicates.ts). A warning, never a block:
 * any failure answers "nothing found" and the form carries on.
 */
export async function similarItemsAction(query: DuplicateQuery, excludeId?: string): Promise<{ ok: boolean; items: SimilarItem[] }> {
  try {
    await requirePermission('inventory:read')
  } catch {
    return { ok: false, items: [] }
  }
  const q: DuplicateQuery = {
    photoHash: isPhotoHash(query?.photoHash) ? query.photoHash : undefined,
    title: text(query?.title, 200),
    category: text(query?.category, 100),
    colors: text(query?.colors, 200),
    material: text(query?.material, 200),
    description: text(query?.description, 2000),
  }
  if (!q.photoHash && !q.title?.trim()) return { ok: true, items: [] }
  try {
    const store = getOpsStore()
    const [items, locations] = await Promise.all([store.listDuplicateCandidates(), store.listLocations()])
    const where = new Map(locations.map((l) => [l.id, l.name]))
    const found = findDuplicates(q, items, typeof excludeId === 'string' ? excludeId : undefined)
    return {
      ok: true,
      items: found.map(({ item, reasons }) => ({ id: item.id, sku: item.sku, title: item.title, photoUrl: item.photoUrl, status: item.status, location: item.locationId ? (where.get(item.locationId) ?? null) : null, reasons })),
    }
  } catch {
    return { ok: false, items: [] }
  }
}

/**
 * Add, relabel or remove the extra angles of an item from its page (the angle panel). Saved on every change:
 * a photo is the thing people take and then walk away from. Conditional on the item's version (a stale
 * panel is refused, never overwrites). A listed item's website gallery follows after the answer.
 */
export async function saveAnglePhotosAction(input: { id: string; version: number; photos: string[] }): Promise<{ ok: boolean; version?: number; message?: string }> {
  const id = z.string().uuid().safeParse(input.id)
  if (!id.success || !Number.isInteger(input.version) || input.version < 1) return { ok: false, message: 'Invalid item.' }
  const photos = Array.isArray(input.photos) ? input.photos.map((x) => String(x).trim()).filter(Boolean) : []
  if (photos.length > MAX_EXTRA_PHOTOS) return { ok: false, message: `Up to ${MAX_EXTRA_PHOTOS} extra photos.` }
  if (photos.some((x) => !/^https:\/\//.test(x) || x.length > 2000)) return { ok: false, message: 'Every photo must be an https link.' }
  let saved: number | undefined
  let who: CurrentUser | undefined
  const res = await runAct('inventory', ['inventory:write'], 'inventory.angles', `item:${id.data}`, { photos: photos.length }, async (u) => {
    who = u
    const r = await editItem(id.data, input.version, { extraPhotos: photos }, { email: u.email, name: u.name })
    if (r.ok) saved = r.item.version
    return r
  }, [`/inventory/${id.data}`, `/shop/items/${id.data}`, '/shop/photos'])
  if (res.ok && who) await syncPhotosInBackground(id.data, who)
  return { ok: !!res.ok, version: saved, message: res.message }
}
