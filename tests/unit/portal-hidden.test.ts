import { describe, expect, it } from 'vitest'
import { seesAttention } from '@/lib/portal/attention-access'
import { PORTAL_FEATURES } from '@/lib/portal/features'

describe('portal home: hidden for now (owner, 2026-12-13)', () => {
  it('scan and ask are switched off', () => {
    expect(PORTAL_FEATURES.scan).toBe(false)
    expect(PORTAL_FEATURES.ask).toBe(false)
  })

  it('"needs attention" is for Yael and Yuval only', () => {
    expect(seesAttention('steimbergyael@gmail.com')).toBe(true)
    expect(seesAttention(' YuvalSte13@Gmail.com ')).toBe(true)
    expect(seesAttention('liattrik@gmail.com')).toBe(false)
    expect(seesAttention('owner@localhost')).toBe(false)
    expect(seesAttention('')).toBe(false)
    expect(seesAttention(undefined)).toBe(false)
  })
})
