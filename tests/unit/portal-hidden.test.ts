import { describe, expect, it } from 'vitest'
import { seesOwnerPanels } from '@/lib/portal/attention-access'
import { PORTAL_FEATURES } from '@/lib/portal/features'

describe('portal home: hidden for now (owner, 2026-12-13)', () => {
  it('scan and ask are switched off', () => {
    expect(PORTAL_FEATURES.scan).toBe(false)
    expect(PORTAL_FEATURES.ask).toBe(false)
  })

  it('"today" and "needs attention" are for the owner role only', () => {
    expect(seesOwnerPanels('owner')).toBe(true)
    for (const r of ['admin', 'ops_manager', 'seller', 'scheduler', 'viewer', '', null, undefined]) expect(seesOwnerPanels(r)).toBe(false)
  })
})
