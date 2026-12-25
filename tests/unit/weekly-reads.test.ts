import { describe, expect, it } from 'vitest'
import { readersOf, type WeeklyOpen } from '@/lib/weekly/model'
import { memoryWeeklyReadStore } from '@/lib/weekly/reads'

describe('weekly summary: who opened it', () => {
  it('counts one row per person, first open kept, only for a published summary', async () => {
    const rows = new Map<string, WeeklyOpen & { reportId: string }>()
    let t = 0
    const store = memoryWeeklyReadStore(rows, async (id) => id === 'pub', () => new Date(Date.UTC(2026, 11, 25, 10, t++)).toISOString())
    await store.record('pub', 'a')
    await store.record('pub', 'a')
    await store.record('pub', 'b')
    await store.record('draft', 'a')
    const a = (await store.forReport('pub')).find((o) => o.profileId === 'a')!
    expect(a.opens).toBe(2)
    expect(a.firstOpenedAt < a.lastOpenedAt).toBe(true)
    expect(await store.forReport('draft')).toEqual([])
    expect((await store.counts(['pub', 'draft'])).get('pub')).toBe(2)
  })

  it('names who opened (earliest first) and who has not yet, from the team only', () => {
    const opens: WeeklyOpen[] = [
      { profileId: 'p2', firstOpenedAt: '2026-12-25T12:00:00Z', lastOpenedAt: '2026-12-25T12:00:00Z', opens: 1 },
      { profileId: 'p1', firstOpenedAt: '2026-12-25T10:00:00Z', lastOpenedAt: '2026-12-25T11:00:00Z', opens: 3 },
      { profileId: 'gone', firstOpenedAt: '2026-12-25T13:00:00Z', lastOpenedAt: '2026-12-25T13:00:00Z', opens: 1 },
    ]
    const staff = [{ id: 'p1', name: 'גיל' }, { id: 'p2', name: 'ליאת' }, { id: 'p3', name: 'דפנה' }, { id: 'o', name: 'יעל' }]
    const team = staff.filter((p) => p.id !== 'o')
    const r = readersOf(opens, staff, team)
    expect(r.opened.map((o) => o.name)).toEqual(['גיל', 'ליאת', 'איש צוות'])
    expect(r.notOpened).toEqual(['דפנה'])
    expect(r.teamSize).toBe(3)
    // Without the staff list: the count still shows, no "not opened" list.
    expect(readersOf(opens, null, null)).toMatchObject({ notOpened: null, teamSize: null })
  })
})
