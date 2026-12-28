import { describe, expect, it } from 'vitest'
import { pairDurations } from '@/lib/selfcheck/pairs'

describe('pairDurations (production check: add-item timings)', () => {
  it('pairs each outcome with the same person’s request before it, newest first', () => {
    const rows = [
      { at: '2026-12-28T10:00:00.000Z', actor_email: 'a', outcome: 'requested' },
      { at: '2026-12-28T10:00:01.000Z', actor_email: 'b', outcome: 'requested' },
      { at: '2026-12-28T10:00:04.500Z', actor_email: 'a', outcome: 'succeeded' },
      { at: '2026-12-28T10:00:03.000Z', actor_email: 'b', outcome: 'failed' },
      { at: '2026-12-28T11:00:00.000Z', actor_email: 'a', outcome: 'succeeded' },
    ]
    expect(pairDurations(rows)).toEqual([4500, 2000])
  })

  it('ignores a request answered more than two minutes later', () => {
    expect(pairDurations([
      { at: '2026-12-28T10:00:00.000Z', actor_email: 'a', outcome: 'requested' },
      { at: '2026-12-28T10:05:00.000Z', actor_email: 'a', outcome: 'succeeded' },
    ])).toEqual([])
  })
})
