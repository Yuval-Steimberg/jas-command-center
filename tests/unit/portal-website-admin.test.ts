import { describe, expect, it } from 'vitest'
import { orderSections, sectionHe, WEBSITE_ERRORS_HE } from '@/lib/portal/website-admin-he'
import { failHe } from '@/lib/portal/he-messages'

describe('website admin in Hebrew', () => {
  it('lists sections in the website manager\'s order, unknown ones last', () => {
    expect(orderSections(['shop', 'zzz', 'about', 'home'])).toEqual(['home', 'about', 'shop', 'zzz'])
    expect(sectionHe('home')).toBe('דף הבית')
    expect(sectionHe('new_page')).toBe('new page')
  })

  it('says the console\'s validation answers in Hebrew', () => {
    const he = (m: string) => failHe(m, 'לא נשמר.', WEBSITE_ERRORS_HE)
    expect(he('Nothing changed.')).toBe('לא שונה כלום.')
    expect(he('The strike-through price must be higher than the price.')).toBe('המחיר לפני ההנחה צריך להיות גבוה מהמחיר.')
    expect(he('A percent discount is a whole number from 1 to 100.')).toBe('הנחה באחוזים היא מספר שלם מ-1 עד 100.')
    // A stale row is the common "someone changed it" answer, not a validation error.
    expect(he('Changed since you loaded it: reload')).toContain('מישהו אחר שינה')
    // Anything unmapped still reaches the person, after a Hebrew lead.
    expect(he('Something new')).toBe('לא נשמר. Something new')
  })
})
