import { describe, expect, it } from 'vitest'
import { ROLES } from '@/lib/auth/rbac'
import { ROLE_SUMMARY_HE, roleCapabilitiesHe } from '@/lib/staff/roles-he'

describe('roles explained in Hebrew', () => {
  it('every role has a summary', () => {
    for (const r of ROLES) expect(ROLE_SUMMARY_HE[r], r).toBeTruthy()
  })
  it('lists only what the permissions allow', () => {
    expect(roleCapabilitiesHe('owner')).toContain('מנהל/ת את הצוות וההרשאות')
    expect(roleCapabilitiesHe('admin')).not.toContain('מנהל/ת את הצוות וההרשאות')
    expect(roleCapabilitiesHe('seller')).toContain('רושם/ת מכירות בקופה')
    expect(roleCapabilitiesHe('seller')).not.toContain('רואה דוחות מכירה ומלאי')
    expect(roleCapabilitiesHe('scheduler')).toEqual([])
  })
  it('follows a per-deployment override', () => {
    expect(roleCapabilitiesHe('seller', { seller: { 'inventory:financial': false } })).not.toContain('רושם/ת מכירות בקופה')
  })
})
