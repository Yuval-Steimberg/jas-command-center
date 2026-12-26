import { describe, expect, it } from 'vitest'
import { websiteRefusalHe } from '@/lib/sales/website-refusal'

describe('websiteRefusalHe', () => {
  it('says a shopper is paying, with the wait', () => {
    expect(websiteRefusalHe('Someone is paying for this product on the website right now. Try again in 30 minutes, or once their payment has gone through.')).toMatch(/בעוד 30 דקות/)
  })
  it('says the website did not answer, and that nothing was recorded', () => {
    expect(websiteRefusalHe('the website could not be reached (fetch failed)')).toMatch(/האתר לא ענה, ולכן המכירה לא נרשמה/)
  })
  it('keeps a Hebrew message as is', () => {
    expect(websiteRefusalHe('נמכר כבר באתר.')).toBe('נמכר כבר באתר')
  })
  it('names anything else as a refusal', () => {
    expect(websiteRefusalHe('weird')).toBe('האתר סירב (weird)')
  })
})
