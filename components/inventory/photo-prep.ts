// Client-side photo preparation, shared by the item form and the angle panel.
import { HASH_H, HASH_W, differenceHash, toGrey } from '@/lib/inventory/photo-hash'

const MAX_EDGE = 1600

/** Downscale on the device and encode WebP (JPEG where WebP is unsupported); also return the photo's difference hash. */
export async function prepare(file: File): Promise<{ blob: Blob; hash: string }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const tiny = document.createElement('canvas')
  tiny.width = HASH_W
  tiny.height = HASH_H
  const tctx = tiny.getContext('2d', { willReadFrequently: true })!
  tctx.drawImage(bitmap, 0, 0, HASH_W, HASH_H)
  const hash = differenceHash(toGrey(tctx.getImageData(0, 0, HASH_W, HASH_H).data))
  bitmap.close()
  const encode = (type: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.82))
  const webp = await encode('image/webp')
  if (webp?.type === 'image/webp') return { blob: webp, hash }
  const jpeg = await encode('image/jpeg')
  if (!jpeg) throw new Error('This browser could not prepare the photo.')
  return { blob: jpeg, hash }
}
export const asForm = (blob: Blob) => {
  const f = new FormData()
  f.set('file', blob, `photo.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`)
  return f
}

