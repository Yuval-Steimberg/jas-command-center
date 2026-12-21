import { describe, expect, it } from 'vitest'
import { matchesRenewal, parseRenewalFilter, renewalFilterParam } from '@/lib/inventory/renewal'
import { memoryStore } from '@/lib/ops/memory'

describe('renewal level filter', () => {
  it('reads a comma list, repeated params (checkboxes) or both, in scale order', () => {
    expect(parseRenewalFilter('2,1')).toEqual([1, 2])
    expect(parseRenewalFilter(['1', '2', '2'])).toEqual([1, 2])
    expect(parseRenewalFilter(['0,none', '4'])).toEqual([0, 4, 'none'])
  })

  it('drops anything that is not a level', () => {
    expect(parseRenewalFilter('7,x,,-1, 3 ')).toEqual([3])
    expect(parseRenewalFilter(undefined)).toEqual([])
    expect(parseRenewalFilter('')).toEqual([])
  })

  it('writes the address form back', () => {
    expect(renewalFilterParam(['none', 2, 1])).toBe('1,2,none')
    expect(renewalFilterParam([])).toBe('')
    expect(parseRenewalFilter(renewalFilterParam([0, 3, 'none']))).toEqual([0, 3, 'none'])
  })

  it('matches any ticked level; "none" is an unset level; empty passes all', () => {
    expect(matchesRenewal(1, [1, 2])).toBe(true)
    expect(matchesRenewal(3, [1, 2])).toBe(false)
    expect(matchesRenewal(null, [1, 2])).toBe(false)
    expect(matchesRenewal(null, ['none'])).toBe(true)
    expect(matchesRenewal(0, [])).toBe(true)
    expect(matchesRenewal(null, undefined)).toBe(true)
  })

  it('the store lists only items at the chosen levels, with search and status still applied', async () => {
    const store = memoryStore()
    const mk = (title: string, renewalLevel: 0 | 1 | 2 | 3 | 4 | null) => store.createItem({ title, renewalLevel, createdBy: 'a' }, { actorEmail: 'a' })
    await mk('כיסא עץ', 1)
    await mk('שולחן עץ', 2)
    await mk('כיסא מתכת', 3)
    await mk('מנורה', null)
    const titles = async (f: Parameters<typeof store.listItems>[0]) => (await store.listItems(f)).map((i) => i.title).sort()
    expect(await titles({ renewalLevels: [1, 2] })).toEqual(['כיסא עץ', 'שולחן עץ'].sort())
    expect(await titles({ renewalLevels: [1, 2], q: 'כיסא' })).toEqual(['כיסא עץ'])
    expect(await titles({ renewalLevels: ['none'] })).toEqual(['מנורה'])
    expect(await titles({ renewalLevels: [] })).toHaveLength(4)
    expect(await titles({ renewalLevels: [3], statuses: ['sold'] })).toEqual([])
  })
})
