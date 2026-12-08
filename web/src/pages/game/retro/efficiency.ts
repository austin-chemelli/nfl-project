import type { Efficiency } from '../../../data/contract'

/** Pass rate over expected describes a style: more passing is neither better nor worse. */
export const isStyle = (metric: string) => metric.endsWith('_proe')

/**
 * Where a value's bar ends, from the league average: -1..1, positive = better for the offense
 * (for a style metric, more passing). The scale is per stat: the league's wider half of its
 * typical range (p10-p90 around the average) is 0.625 of a side, so a value outside the band
 * still has room before it is clipped. Null without a value or a league average.
 */
export function barFrac(e: Pick<Efficiency, 'league' | 'league_lo' | 'league_hi' | 'higher_is_better' | 'metric'>, v: number | null | undefined): number | null {
  if (v == null || e.league == null) return null
  const half = Math.max(
    e.league_hi != null ? Math.abs(e.league_hi - e.league) : 0,
    e.league_lo != null ? Math.abs(e.league - e.league_lo) : 0,
  )
  if (!half) return 0
  let d = (v - e.league) / (half * 1.6)
  if (!e.higher_is_better && !isStyle(e.metric)) d = -d
  return Math.max(-1, Math.min(1, d))
}
