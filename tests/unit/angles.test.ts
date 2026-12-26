import { describe, expect, it } from 'vitest'
import { angleCoverage, missingAngles, photoAngle, sortByAngle, tagPhoto, untagged } from '@/lib/inventory/angles'
import { websitePhotos } from '@/lib/inventory/catalog'

const AVAILABLE = ['in_storage', 'listed']
const row = (over: Record<string, unknown>) => ({ id: 'x', status: 'listed', quantity: 1, priceMinor: 10000, photoUrl: 'https://p/main.jpg', extraPhotos: [] as string[], websiteProductId: null as number | null, websiteWanted: false, ...over })

describe('photo angles', () => {
  it('labels a link by its fragment and reads it back', () => {
    const l = tagPhoto('https://p/a.jpg', 'wear')
    expect(l).toBe('https://p/a.jpg#angle=wear')
    expect(photoAngle(l)).toBe('wear')
    expect(photoAngle(tagPhoto(l, 'side'))).toBe('side')
    expect(tagPhoto(l, null)).toBe('https://p/a.jpg')
    expect(untagged(l)).toBe('https://p/a.jpg')
    expect(photoAngle('https://p/a.jpg#angle=front')).toBeNull()
    expect(photoAngle(null)).toBeNull()
  })

  it('orders angles side, back, inside, close-up, wear, then unlabelled photos as added', () => {
    expect(sortByAngle(['https://p/u1.jpg', 'https://p/w.jpg#angle=wear', 'https://p/s.jpg#angle=side', 'https://p/u2.jpg'])).toEqual([
      'https://p/s.jpg#angle=side', 'https://p/w.jpg#angle=wear', 'https://p/u1.jpg', 'https://p/u2.jpg',
    ])
  })

  it('the website gallery keeps the labels, in angle order, after the original main photo', () => {
    const item = { photoUrl: 'https://p/main.jpg', extraPhotos: ['https://p/w.jpg#angle=wear', 'https://p/s.jpg#angle=side'], catalogPhotoUrl: 'https://p/cat.jpg', catalogPhotoFrom: 'https://p/main.jpg', catalogPhotoOff: false }
    expect(websitePhotos(item)).toEqual({ main: 'https://p/cat.jpg', gallery: ['https://p/main.jpg#original', 'https://p/s.jpg#angle=side', 'https://p/w.jpg#angle=wear'] })
  })

  it('complete = main photo, side, back, and a close-up or a wear photo', () => {
    expect(angleCoverage(row({})).missing).toEqual(['side', 'back', 'detail'])
    const full = row({ extraPhotos: ['https://p/1#angle=side', 'https://p/2#angle=back', 'https://p/3#angle=wear'] })
    expect(angleCoverage(full).complete).toBe(true)
    expect(angleCoverage({ ...full, photoUrl: null }).complete).toBe(false)
    expect(angleCoverage(row({ extraPhotos: ['https://p/u.jpg'] }))).toMatchObject({ unlabelled: 1, photos: 2, complete: false })
  })

  it('the catch-up list: buyable pieces only, website first, then the most expensive', () => {
    const rows = missingAngles([
      row({ id: 'cheap-online', priceMinor: 5000, websiteProductId: 7 }),
      row({ id: 'dear-shop', priceMinor: 900000 }),
      row({ id: 'dear-online', priceMinor: 300000, websiteWanted: true }),
      row({ id: 'sold', status: 'sold', priceMinor: 999999 }),
      row({ id: 'none-left', quantity: 0 }),
      row({ id: 'done', extraPhotos: ['https://p/1#angle=side', 'https://p/2#angle=back', 'https://p/3#angle=detail'] }),
    ], AVAILABLE)
    expect(rows.map((r) => r.item.id)).toEqual(['dear-online', 'cheap-online', 'dear-shop'])
  })
})
