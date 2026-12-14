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

  it('tells apart the website\'s refusals that share words', () => {
    const he = (m: string) => failHe(m, 'לא נשמר.', WEBSITE_ERRORS_HE)
    expect(he('A category with that name already exists')).toBe('כבר יש קטגוריה בשם הזה.')
    expect(he('The code SUMMER10 already exists')).toContain('כבר יש קוד כזה')
    expect(he('Another post already uses the address /blog/x')).toBe('הכתובת הזו כבר תפוסה. בחרו כתובת אחרת.')
    expect(he('This campaign was already sent (or is sending). Check the history.')).toContain('כבר נשלח')
    expect(he('That subscriber is already gone')).toBe('הנרשם כבר הוסר.')
    expect(he('The price must be an amount in shekels, like 120 or 89.90.')).toContain('מחיר כותבים כמספר')
    expect(he('Other records still point at this product. Unpublish it instead.')).toContain('להסתיר אותו')
  })
})
