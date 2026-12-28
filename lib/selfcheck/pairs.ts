/** Newest first in, newest first out: each outcome row paired with the same person's request just before it (≤ 2 min). */
export function pairDurations(rows: { at: string; actor_email: string; outcome: string }[]): number[] {
  const asc = [...rows].sort((a, b) => a.at.localeCompare(b.at))
  const open = new Map<string, number>()
  const out: number[] = []
  for (const r of asc) {
    const t = Date.parse(r.at)
    if (r.outcome === 'requested') open.set(r.actor_email, t)
    else {
      const s = open.get(r.actor_email)
      if (s != null && t - s >= 0 && t - s <= 120_000) out.push(t - s)
      open.delete(r.actor_email)
    }
  }
  return out.reverse()
}
