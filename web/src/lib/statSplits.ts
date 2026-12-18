/** Stat splits (M37): which of a game's splits sit where. Mirrors src/nfl/stat_splits.py. */
import type { Game, StatSplit } from '../data/contract'

export type SplitNote = { s: StatSplit; color: string }

/** Both teams' splits on a game, each with its side's team color, away first. */
export function gameSplits(g: Game): SplitNote[] {
  const sp = g.splits
  if (!sp) return []
  return [
    ...sp.away.map((s) => ({ s, color: 'var(--team-away)' })),
    ...sp.home.map((s) => ({ s, color: 'var(--team-home)' })),
  ]
}

/** The tape notes that sit under these features. */
export function notesFor(g: Game, features: string[]): SplitNote[] {
  const want = new Set(features)
  return gameSplits(g).filter(({ s }) => s.feature != null && want.has(s.feature))
}
