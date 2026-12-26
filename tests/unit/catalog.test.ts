import { describe, expect, it } from 'vitest'
import { catalogEditFields, catalogLookFields, catalogSubject, PRODUCTION_LOOK, catalogState, isAccountFailure, needsCatalogPhoto, websiteBlockers, websitePhotos } from '@/lib/inventory/catalog'

const base = { photoUrl: 'https://p/orig.jpg', extraPhotos: ['https://p/side.jpg'], catalogPhotoUrl: null as string | null, catalogPhotoFrom: null as string | null, catalogPhotoOff: false, catalogPhotoError: null as string | null }

describe('website photos: the catalog photo never hides the real piece', () => {
  it('without a catalog photo the website gets the originals as before', () => {
    expect(websitePhotos(base)).toEqual({ main: 'https://p/orig.jpg', gallery: ['https://p/side.jpg'] })
  })
  it('with a current catalog photo it is the main image and EVERY original is in the gallery', () => {
    const it = { ...base, catalogPhotoUrl: 'https://p/cat.jpg', catalogPhotoFrom: 'https://p/orig.jpg' }
    expect(websitePhotos(it)).toEqual({ main: 'https://p/cat.jpg', gallery: ['https://p/orig.jpg#original', 'https://p/side.jpg'] })
  })
  it('the original is labelled for the shop order: clean, or clean but worth a retake; an unedited photo has no label', () => {
    const it = { ...base, catalogPhotoUrl: 'https://p/cat.jpg', catalogPhotoFrom: 'https://p/orig.jpg' }
    expect(websitePhotos({ ...it, catalogPhotoError: 'כדאי לצלם שוב: השולחן חתוך' }).gallery[0]).toBe('https://p/orig.jpg#original=retake')
    expect(JSON.stringify(websitePhotos({ ...it, catalogPhotoOff: true }))).not.toContain('#original')
    expect(JSON.stringify(websitePhotos(base))).not.toContain('#original')
  })
  it('a catalog photo of an OLD main photo is not used', () => {
    const it = { ...base, catalogPhotoUrl: 'https://p/cat.jpg', catalogPhotoFrom: 'https://p/older.jpg' }
    expect(websitePhotos(it).main).toBe('https://p/orig.jpg')
    expect(catalogState(it)).toBe('pending')
    expect(needsCatalogPhoto(it)).toBe(true)
  })
  it('"use the original" wins over a ready catalog photo', () => {
    const it = { ...base, catalogPhotoUrl: 'https://p/cat.jpg', catalogPhotoFrom: 'https://p/orig.jpg', catalogPhotoOff: true }
    expect(websitePhotos(it).main).toBe('https://p/orig.jpg')
    expect(catalogState(it)).toBe('original')
    expect(needsCatalogPhoto(it)).toBe(false)
  })
})

describe('catalog photo: made once per photo', () => {
  it('a failure is not retried for the same photo (no paying every hour)', () => {
    const it = { ...base, catalogPhotoFrom: 'https://p/orig.jpg', catalogPhotoError: 'Photoroom answered 500' }
    expect(needsCatalogPhoto(it)).toBe(false)
    expect(catalogState(it)).toBe('failed')
  })
  it('an ACCOUNT failure (no credit, key refused) is tried again, as stored in production', () => {
    const credit = 'the Photoroom account is out of credit or has no plan: You have exhausted the number of images in your plan.'
    expect(needsCatalogPhoto({ ...base, catalogPhotoFrom: 'https://p/orig.jpg', catalogPhotoError: credit })).toBe(true)
    expect(needsCatalogPhoto({ ...base, catalogPhotoFrom: 'https://p/orig.jpg', catalogPhotoError: 'Photoroom refused the API key: invalid' })).toBe(true)
    expect(isAccountFailure(credit)).toBe(true)
    expect(isAccountFailure('Photoroom answered 503: Firebase sign-in is temporarily unavailable.')).toBe(false)
    // "use the original" still wins
    expect(needsCatalogPhoto({ ...base, catalogPhotoFrom: 'https://p/orig.jpg', catalogPhotoError: credit, catalogPhotoOff: true })).toBe(false)
  })
  it('before migration 0016 (columns undefined) nothing is made', () => {
    const it = { photoUrl: 'https://p/orig.jpg' } as never
    expect(needsCatalogPhoto(it)).toBe(false)
    expect(catalogState(it)).toBe('unavailable')
  })
  it('no https photo, nothing to make', () => {
    expect(needsCatalogPhoto({ ...base, photoUrl: 'http://p/x.jpg' })).toBe(false)
    expect(needsCatalogPhoto({ ...base, photoUrl: null })).toBe(false)
  })
})

describe('Photoroom request: only edits around the product', () => {
  it('asks for cut-out, backdrop, shadow, hue-preserving light, 4:5 JPEG', () => {
    expect(catalogEditFields()).toEqual({
      removeBackground: 'true', 'background.color': 'F6F1E4', padding: '0.1', outputSize: '1600x2000', 'shadow.mode': 'ai.soft', 'export.format': 'jpeg',
      'lighting.mode': 'ai.preserve-hue-and-saturation',
    })
  })
  it('never asks for anything that redraws the item', () => {
    const keys = Object.keys(catalogEditFields()).join(' ')
    for (const banned of ['beautify', 'upscale', 'uncrop', 'expand', 'textRemoval', 'describeAnyChange', 'background.prompt', 'templateId']) expect(keys).not.toContain(banned)
  })
  it('retry without relight; a bad backdrop value falls back to cream', () => {
    expect(catalogEditFields({ lighting: false })).not.toHaveProperty('lighting.mode')
    expect(catalogEditFields({ background: '#ffffff' })['background.color']).toBe('FFFFFF')
    expect(catalogEditFields({ background: 'red;x' })['background.color']).toBe('F6F1E4')
  })
})

describe('ready for the website, with nobody pressing anything', () => {
  const locs = [{ id: 'shop', name: 'חנות' }, { id: 'ws', name: 'בית מלאכה' }]
  const ready = { status: 'in_storage' as const, photoUrl: 'https://p/o.jpg', priceMinor: 45000, priceApproved: true, quantity: 1, locationId: 'shop' }
  it('in storage, photo, approved price, not in the workshop', () => {
    expect(websiteBlockers(ready, locs)).toEqual([])
  })
  it("the AI's price never goes up alone", () => {
    expect(websiteBlockers({ ...ready, priceApproved: false }, locs)).toEqual(['price_not_approved'])
    expect(websiteBlockers({ ...ready, priceMinor: null }, locs)).toEqual(['price'])
  })
  it('an unfinished piece in the workshop waits', () => {
    expect(websiteBlockers({ ...ready, locationId: 'ws' }, locs)).toEqual(['workshop'])
  })
  it('no photo, sold or no stock', () => {
    expect(websiteBlockers({ ...ready, photoUrl: null, status: 'sold', quantity: 0 }, locs)).toEqual(['status', 'photo', 'stock'])
  })
})

describe('catalog looks', () => {
  it('names the item from its Hebrew category, compounds first; unknown = no prompt', () => {
    expect(catalogSubject('קונסולה')).toBe('console table')
    expect(catalogSubject('שולחן צד , חרדל')).toBe('table')
    expect(catalogSubject('כיסא בר')).toBe('chair')
    expect(catalogSubject('שידת לילה')).toBe('chest of drawers')
    expect(catalogSubject('אחר')).toBeNull()
    expect(catalogSubject(null)).toBeNull()
  })
  it('current = production fields; focused keeps the named item and drops shop props; grounded adds the fixed shadow model', () => {
    expect(catalogLookFields('current')).toEqual({ fields: catalogEditFields(), headers: {} })
    const f = catalogLookFields('focused', { subject: 'table' })
    expect(f.fields).toMatchObject({ 'segmentation.prompt': 'table', 'shadow.mode': 'ai.soft' })
    expect(f.fields['segmentation.negativePrompt']).toMatch(/vase.*price tag/)
    expect(catalogLookFields('focused', { subject: null }).fields).not.toHaveProperty('segmentation.prompt')
    // Production: today's edit, only the shadow changes; nothing removed from the photo.
    expect(PRODUCTION_LOOK).toBe('shadow')
    const p = catalogLookFields('shadow', { subject: 'table' })
    expect(p.fields).toMatchObject({ ...catalogEditFields(), 'shadow.mode': 'ai.auto-with-overrides', 'shadow.intensityOverride': '0.65' })
    expect(Object.keys(p.fields).join(' ')).not.toMatch(/segmentation/)
    expect(p.headers).toEqual({ 'pr-ai-shadows-model-version': '2026-04-15' })
    const g = catalogLookFields('grounded', { subject: 'table' })
    expect(g.fields).toMatchObject({ 'shadow.mode': 'ai.auto-with-overrides', 'shadow.subjectPoseOverride': 'upright' })
    expect(g.headers).toEqual({ 'pr-ai-shadows-model-version': '2026-04-15' })
    // Never an AI change to the item itself.
    expect(Object.keys(g.fields).join(' ')).not.toMatch(/uncrop|expand|upscale|beautif|describeAnyChange/i)
  })
})
