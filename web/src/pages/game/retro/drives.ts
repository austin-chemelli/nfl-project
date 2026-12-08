/** Drive by drive: the lede, how a drive ended, and where on the field a snap was (retro schema 9). */
import type { Drive, DrivePlay, RetroGame } from '../../../data/contract'

/** Turnovers that count in the lede: the offense gave the ball up. Returns of punts and kicks are special teams. */
// as the Turnovers phase counts them: interceptions and lost fumbles
const GIVEAWAYS = new Set(['interception', 'fumble'])
const isGiveaway = (d: Drive) => d.turnover != null && GIVEAWAYS.has(d.turnover)

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** One sentence over the drives: how often each team scored (away first), then the turnovers when there were any. */
export function driveLede(r: Pick<RetroGame, 'away' | 'home' | 'drives'>): string | null {
  const ds = r.drives
  if (!ds?.length) return null
  const line = (team: string) => {
    const own = ds.filter((d) => d.team === team)
    return { team, scored: own.filter((d) => d.result === 'Touchdown' || d.result === 'Field goal').length, n: own.length }
  }
  const a = line(r.away)
  const h = line(r.home)
  const base = `${a.team} scored on ${a.scored} of ${a.n} drives, ${h.team} on ${h.scored} of ${h.n}`
  const lost = ds.filter(isGiveaway)
  if (!lost.length) return `${base}.`
  const tds = lost.filter((d) => d.defense_td).length
  const ret = tds === 0 ? '' : tds === 1 ? ', one returned for a touchdown' : `, ${tds} returned for a touchdown`
  return `${base}; ${count(lost.length, 'turnover')}${ret}.`
}

/** How a drive ended, in words. Falls back to the result text for older records and ordinary endings. */
export function driveEnding(d: Drive, home: string, away: string): string {
  const other = d.team === home ? away : home
  const back = `returned for a ${other} touchdown`
  if (d.defense_td) {
    if (d.turnover === 'interception') return `Interception, ${back}`
    if (d.turnover === 'fumble') return `Fumble lost, ${back}`
    if (d.turnover === 'blocked_kick') return `Blocked kick, ${back}`
    if (d.turnover === 'punt_return') return 'Punt returned for a touchdown'
    if (d.turnover === 'kick_return') return 'Kick returned for a touchdown'
  }
  if (d.turnover === 'interception') return 'Interception'
  if (d.turnover === 'fumble') return 'Fumble lost'
  if (d.turnover === 'downs') return 'Turnover on downs'
  if (d.turnover === 'blocked_kick') return 'Blocked kick'
  if (d.result == null) return 'Result not recorded'
  return d.result === 'Opp touchdown' ? 'Touchdown for the defense' : d.result === 'End of half' ? 'Ran out of time' : d.result
}

/** A spot in field terms: yards from the offense's own goal 30 -> "ARI 30", 70 -> "PHI 30", 50 -> "50". */
export function spot(yl: number | null, offense: string, defense: string): string | null {
  if (yl == null) return null
  const y = Math.round(yl)
  if (y === 50) return '50'
  return y < 50 ? `${offense} ${y}` : `${defense} ${100 - y}`
}

const ORD = ['', '1st', '2nd', '3rd', '4th']

/** "3rd & 4", or null when the snap has no down (kickoffs, tries). */
export function downAndDistance(s: DrivePlay): string | null {
  if (s.down == null || s.down < 1 || s.down > 4) return null
  return s.togo == null ? ORD[s.down] : `${ORD[s.down]} & ${s.togo}`
}

const KIND_LABELS: Record<string, string> = {
  kickoff: 'Kickoff', extra_point: 'Extra point', two_point: '2-pt try', penalty: 'Penalty', punt: 'Punt',
  field_goal: 'Field goal', kneel: 'Kneel', spike: 'Spike',
}

/** The label for a snap's lead column: down and distance, else what kind of snap it was. */
export function snapLabel(s: DrivePlay): string {
  if (s.kind === 'penalty') return 'Penalty'
  return downAndDistance(s) ?? KIND_LABELS[s.kind] ?? s.kind.replace(/_/g, ' ')
}

/** One key play as a short line: "3rd & 4 · ARI 40 · K.Slovis pass …". */
export function keyPlayLine(s: DrivePlay, offense: string, defense: string): string {
  const where = s.kind === 'kickoff' ? null : spot(s.yl, offense, defense)
  return [snapLabel(s), where, s.text].filter(Boolean).join(' · ')
}

export const TAG_CHIPS: [tag: string, label: string][] = [
  ['td', 'TD'], ['def_td', 'Defense TD'], ['int', 'INT'], ['fumble_lost', 'Fumble lost'], ['downs', 'Turnover on downs'], ['penalty', 'Penalty'],
]
