import type { Efficiency } from '../../../data/contract'
import { fmtEff } from '../../../lib/format'

/** Pass rate over expected describes a style: more passing is neither better nor worse. */
export const isStyle = (metric: string) => metric.endsWith('_proe')

/** A difference in the metric's unit: EPA as is, rates in percentage points. */
export function effDelta(d: number, unit: string): string {
  const sign = d < 0 ? '−' : '+'
  if (unit === 'epa') return `${sign}${Math.abs(d).toFixed(2)}`
  if (unit === 'pct') return `${sign}${(100 * Math.abs(d)).toFixed(1)} pts`
  return `${sign}${Math.abs(d).toFixed(1)} pts`
}

/** Smaller than this, a difference reads as "about the same". */
const SAME: Record<string, number> = { epa: 0.02, pct: 0.01, pp: 1 }

export type Compare = { text: string; favors: 'off' | 'def' | null; title: string }

/**
 * The game against a reference, from the offense's view: "+0.18 better", "−0.05 worse", "same";
 * a style metric says "more passing" / "less passing" and favors no one.
 */
export function compare(e: Pick<Efficiency, 'game' | 'unit' | 'higher_is_better' | 'metric'>, ref: number | null | undefined, refLabel: string): Compare | null {
  if (e.game == null || ref == null) return null
  const d = e.game - ref
  const title = `${refLabel}: ${fmtEff(ref, e.unit)}`
  if (Math.abs(d) < (SAME[e.unit] ?? 0)) return { text: 'about the same', favors: null, title }
  if (isStyle(e.metric)) return { text: `${effDelta(d, e.unit)} ${d > 0 ? 'more' : 'less'} passing`, favors: null, title }
  const better = (d > 0) === e.higher_is_better
  return { text: `${effDelta(d, e.unit)} ${better ? 'better' : 'worse'}`, favors: better ? 'off' : 'def', title }
}

/** 0..1 along the league track, oriented so 1 is better for the offense; null without a band. */
export function trackPos(e: Pick<Efficiency, 'game' | 'league_lo' | 'league_hi' | 'higher_is_better' | 'metric'>, v: number | null | undefined): number | null {
  if (v == null || e.league_lo == null || e.league_hi == null || e.league_hi === e.league_lo) return null
  // the band (p10-p90) fills the middle 60% of the track, so a value outside it still has room
  let x = 0.2 + (0.6 * (v - e.league_lo)) / (e.league_hi - e.league_lo)
  if (!e.higher_is_better && !isStyle(e.metric)) x = 1 - x
  return Math.min(1, Math.max(0, x))
}
