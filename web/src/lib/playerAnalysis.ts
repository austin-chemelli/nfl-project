/** M32 player analysis: words and ordering shared by the Preview, Health and the team's Players tab. */
import type { Backup, PlayerClaim, PlayerForm, TeamFile } from '../data/contract'
import { LEADER_CATEGORIES } from './players'

export const KIND_LABEL: Record<string, string> = { qb: 'passing', rb: 'rushing', te: 'receiving', edge: 'pass rush', wr: 'receiving' }

/** His usual, in words: "76 rushing yards a game". */
export function usualWords(kind: string, v: number): string {
  if (kind === 'qb') return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} expected points a game`
  if (kind === 'edge') return `${v.toFixed(1)} pressures a game`
  return `${Math.round(v)} ${kind === 'rb' ? 'rushing' : 'receiving'} yards a game`
}

/** What the opponent gives up over usual: "LV's run defense gives backs 37 yards more than usual". */
export function allowedWords(c: PlayerClaim): string {
  const a = Math.abs(c.allowed)
  const more = c.allowed >= 0 ? 'more' : 'fewer'
  if (c.kind === 'qb') return `${c.opp}'s pass defense gives QBs ${a.toFixed(1)} expected points ${more} than usual`
  if (c.kind === 'edge') return `${c.opp}'s line gives rushers ${a.toFixed(1)} pressures ${more} than usual`
  return `${c.opp}'s ${c.kind === 'rb' ? 'run defense gives backs' : 'defense gives tight ends'} ${Math.round(a)} yards ${more} than usual`
}

/** Backups worth showing first: key players, then a measured read, then the rest. */
export function sortBackups(bs: Backup[]): Backup[] {
  const order = (b: Backup) => (b.key ? 0 : 2) + (b.measure ? 0 : 1)
  return [...bs].sort((a, b) => order(a) - order(b))
}

// a last-three-games swing worth naming: a quarter of his usual and at least this much
const NOTABLE: Record<string, number> = { qb: 3, rb: 15, wr: 15, te: 12, edge: 0.7 }

export function formValue(kind: string, v: number | null): string {
  if (v == null) return '–'
  if (kind === 'qb') return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`
  if (kind === 'edge') return v.toFixed(1)
  return String(Math.round(v))
}

export function lately(f: PlayerForm): { text: string; tone: 'up' | 'down' | 'flat' | 'none' } {
  if (f.lately == null || f.before == null) return { text: 'too few games', tone: 'none' }
  const d = f.lately
  const notable = Math.abs(d) >= (NOTABLE[f.kind] ?? Infinity) && Math.abs(d) >= 0.25 * Math.abs(f.before)
  if (!notable) return { text: 'about his usual', tone: 'flat' }
  return { text: `${d > 0 ? '+' : '−'}${formValue(f.kind, Math.abs(d)).replace(/^[+−]/, '')} a game`, tone: d > 0 ? 'up' : 'down' }
}

export function hasPlayers(file: TeamFile | undefined): boolean {
  if (!file) return false
  return Boolean(file.health || file.analysis || LEADER_CATEGORIES.some((c) => file.leaders?.[c.id]?.length))
}

/** A draft band in words, for the prior behind a thin record. */
export const BAND_WORDS: Record<string, string> = {
  '1st round': '1st-round picks',
  '2nd-3rd': '2nd- and 3rd-round picks',
  '4th-7th': 'picks from rounds 4-7',
  undrafted: 'undrafted players',
  all: 'players',
}

/** Where a target went, short to deep (M32.7, src/nfl/players/styles.py AREAS). */
export const AREA_ORDER = ['behind', 'outside_short', 'middle_short', 'deep'] as const
export const AREA_SHORT: Record<string, string> = {
  behind: 'behind the line',
  outside_short: 'short outside',
  middle_short: 'short middle',
  deep: 'deep',
}
