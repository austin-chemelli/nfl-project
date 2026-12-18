/**
 * Unit ranks (M36, src/nfl/units.py): one rank per unit, the same on every page. A blend of expected
 * points per play (half), success rate and explosive-play rate (a quarter each), garbage time out, not
 * adjusted for opponents; the figure against average opponents and the schedule are shown beside it.
 */
import type { TeamRow, UnitRank } from '../data/contract'
import { ordinal } from './rank'

export type UnitId = 'off' | 'def' | 'pass_off' | 'pass_def' | 'run_off' | 'run_def'

export const UNITS: { id: UnitId; label: string; faced: string; def: boolean }[] = [
  { id: 'off', label: 'Offense', faced: 'defenses', def: false },
  { id: 'def', label: 'Defense', faced: 'offenses', def: true },
  { id: 'pass_off', label: 'Pass offense', faced: 'pass defenses', def: false },
  { id: 'pass_def', label: 'Pass defense', faced: 'passing offenses', def: true },
  { id: 'run_off', label: 'Run offense', faced: 'run defenses', def: false },
  { id: 'run_def', label: 'Run defense', faced: 'run games', def: true },
]

/** A schedule among this many toughest or easiest is worth saying (the game page uses the same bar). */
export const SCHED_EDGE = 5

const signed = (v: number, d: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(d)}`
const pct = (v: number) => `${(100 * v).toFixed(1)}%`

/** The three parts with their ranks: "+0.059 EPA a play (15th) · 48.4% success (25th) · 8.8% explosive (24th)". A defense's are what it allowed. */
export function partsText(u: UnitRank, def: boolean): string {
  const a = def ? ' allowed' : ''
  return `${signed(u.epa_pp, 3)} EPA a play${a} (${ordinal(u.epa_rank)}) · ${pct(u.success)} success${a} (${ordinal(u.success_rank)}) · ${pct(u.explosive)} explosive${a} (${ordinal(u.explosive_rank)})`
}

/** "Against average opponents: 24th", or null without the figure. */
export function adjustedText(u: UnitRank): string | null {
  return u.adj_rank == null ? null : `Against average opponents: ${ordinal(u.adj_rank)}`
}

/** "Faced the easiest passing offenses so far", only among the SCHED_EDGE toughest or easiest. */
export function scheduleText(u: UnitRank, faced: string): string | null {
  if (u.sched_rank == null) return null
  const [k, word] = u.sched_rank <= SCHED_EDGE ? [u.sched_rank, 'toughest'] : u.sched_rank > u.of - SCHED_EDGE ? [u.of - u.sched_rank + 1, 'easiest'] : [0, '']
  if (!k) return null
  return `Faced the ${k === 1 ? '' : `${ordinal(k)}-`}${word} ${faced} so far`
}

/** The unit for a `unit.*` feature id, or null. */
export function unitOfFeature(team: TeamRow, featureId: string): UnitRank | null {
  if (!featureId.startsWith('unit.')) return null
  return team.units?.[featureId.slice(5)] ?? null
}

/** A tooltip for a unit cell: the parts, then the figure against average opponents. */
export function unitTitle(team: TeamRow, featureId: string): string | undefined {
  const u = unitOfFeature(team, featureId)
  if (!u) return undefined
  const meta = UNITS.find((x) => `unit.${x.id}` === featureId)
  return [partsText(u, meta?.def ?? false), adjustedText(u)].filter(Boolean).join('. ')
}
