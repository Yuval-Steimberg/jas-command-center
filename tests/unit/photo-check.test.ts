import { describe, expect, it } from 'vitest'
import { readPhotoCheck } from '@/lib/inventory/photo-check'

const a = { part_missing: false, item_changed: false, wrong_item: false, cut_off: false, clutter: false, background_visible: false, reason_he: '' }
describe('before/after check: answers to decision', () => {
  it('any damage to the item throws the edit away, even when the photo is also poor', () => {
    for (const k of ['part_missing', 'item_changed', 'wrong_item'] as const) expect(readPhotoCheck(JSON.stringify({ ...a, [k]: true, cut_off: true, reason_he: 'הברז חתוך' }))).toEqual({ ok: true, damaged: 'הברז חתוך', retake: null })
  })
  it('a poor source photo is a retake, not damage; a clean one is neither; a missing reason still says something', () => {
    expect(readPhotoCheck(JSON.stringify({ ...a, clutter: true }))).toMatchObject({ damaged: null, retake: expect.stringMatching(/./) })
    expect(readPhotoCheck(JSON.stringify(a))).toEqual({ ok: true, damaged: null, retake: null })
  })
  it('an unreadable answer is never read as "fine"', () => {
    expect(readPhotoCheck('ok')).toBeNull()
    expect(readPhotoCheck('{"part_missing":false}')).toBeNull()
  })
})
