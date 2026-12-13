import { describe, expect, it } from 'vitest'
import { failHe, giftStatusHe, toHe } from '@/lib/portal/he-messages'
import { shiftWhenHe, volunteerHe } from '@/lib/portal/volunteers-he'

describe('portal pages answer in Hebrew', () => {
  it('known console refusals get their own Hebrew sentence; anything else keeps the original after a Hebrew lead', () => {
    expect(failHe('Your role cannot make this change.')).toBe('אין לך הרשאה לפעולה הזו.')
    expect(failHe('It changed in the field app since this page loaded. Reload and try again.')).toMatch(/רעננו/)
    expect(failHe('Something odd', 'לא נשמר.')).toBe('לא נשמר. Something odd')
    expect(failHe(undefined, 'לא נשמר.')).toBe('לא נשמר.')
    expect(failHe('Give a reason', 'x', [[/Give a reason/, 'כתבו למה']])).toBe('כתבו למה')
    expect(toHe({ ok: true, message: 'Saved.' }, 'נשמר.')).toMatchObject({ ok: true, message: 'נשמר.' })
  })

  it('gift card states and volunteers are said in Hebrew, and a volunteer without pii is a reference, never a name', () => {
    expect(giftStatusHe('partially_redeemed')).toBe('נוצל בחלקו')
    expect(giftStatusHe('something_new')).toBe('something new')
    const v = { id: 'abcdef123456', fullName: 'דנה כהן', status: 'active' as const }
    expect(volunteerHe(v, true)).toBe('דנה כהן')
    expect(volunteerHe(v, false)).toBe('מתנדב/ת V-abcdef')
    expect(shiftWhenHe({ startsAt: '2026-12-15T07:00:00Z', endsAt: '2026-12-15T11:00:00Z' })).toBe('יום שלישי 15.12 · 09:00–13:00')
  })
})
