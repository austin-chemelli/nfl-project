/**
 * Player stats on the site (ADR 0036): shared wording and columns for the retro's box score and
 * standouts, the week recap, the preview's players to watch and the team page's leaders. Data is
 * nflverse's weekly player stats; no headshots (ADR 0011).
 */
import type { BoxLine, Leader, Standout } from '../data/contract'

export type BoxSection = 'passing' | 'rushing' | 'receiving' | 'defense' | 'kicking'

/** Box-score columns per section: the stat key in `BoxLine.stats` and its header. */
export const BOX_COLUMNS: Record<BoxSection, { key: string; label: string; title: string }[]> = {
  passing: [
    { key: 'cmp_att', label: 'C/ATT', title: 'Completions / attempts' },
    { key: 'yds', label: 'YDS', title: 'Passing yards' },
    { key: 'td', label: 'TD', title: 'Touchdown passes' },
    { key: 'int', label: 'INT', title: 'Interceptions' },
    { key: 'sk', label: 'SK', title: 'Times sacked' },
  ],
  rushing: [
    { key: 'car', label: 'CAR', title: 'Carries' },
    { key: 'yds', label: 'YDS', title: 'Rushing yards' },
    { key: 'avg', label: 'AVG', title: 'Yards per carry' },
    { key: 'td', label: 'TD', title: 'Rushing touchdowns' },
  ],
  receiving: [
    { key: 'rec_tgt', label: 'REC/TGT', title: 'Catches / targets' },
    { key: 'yds', label: 'YDS', title: 'Receiving yards' },
    { key: 'td', label: 'TD', title: 'Receiving touchdowns' },
  ],
  defense: [
    { key: 'tkl', label: 'TKL', title: 'Tackles (solo and assisted)' },
    { key: 'sk', label: 'SK', title: 'Sacks' },
    { key: 'tfl', label: 'TFL', title: 'Tackles for loss' },
    { key: 'int', label: 'INT', title: 'Interceptions' },
    { key: 'pd', label: 'PD', title: 'Passes defended' },
    { key: 'ff', label: 'FF', title: 'Forced fumbles' },
    { key: 'td', label: 'TD', title: 'Defensive touchdowns' },
  ],
  kicking: [
    { key: 'fg', label: 'FG', title: 'Field goals made / attempted' },
    { key: 'lng', label: 'LNG', title: 'Longest field goal' },
    { key: 'xp', label: 'XP', title: 'Extra points made / attempted' },
  ],
}

export const SECTION_LABEL: Record<BoxSection, string> = {
  passing: 'Passing', rushing: 'Rushing', receiving: 'Receiving', defense: 'Defense', kicking: 'Kicking',
}

const n = (v: number | null | undefined) => (v == null ? 0 : v)
/** A stat with half sacks printed as 1.5, whole numbers as 2. */
const num = (v: number | null | undefined) => {
  const x = n(v)
  return Number.isInteger(x) ? String(x) : x.toFixed(1)
}

/** One cell of a box-score row, including the combined columns (C/ATT, REC/TGT, AVG, FG, XP). */
export function boxCell(line: BoxLine, key: string): string {
  const s = line.stats
  switch (key) {
    case 'cmp_att': return `${num(s.cmp)}/${num(s.att)}`
    case 'rec_tgt': return `${num(s.rec)}/${num(s.tgt)}`
    case 'avg': return n(s.car) ? (n(s.yds) / n(s.car)).toFixed(1) : '–'
    case 'fg': return `${num(s.fgm)}/${num(s.fga)}`
    case 'xp': return `${num(s.xpm)}/${num(s.xpa)}`
    case 'lng': return n(s.lng) ? String(n(s.lng)) : '–'
    default: return num(s[key])
  }
}

/** Signed EPA as the site prints it: +4.2, −1.0. */
export const epaText = (v: number | null | undefined) => (v == null ? '–' : `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}`)

/** A player's average is worth quoting only over three earlier games (as the record's sentences). */
export const showUsual = (s: Pick<Standout, 'usual' | 'n_prior'>) => s.usual != null && s.n_prior >= 3

/** What each standout kind is called on the page, and its one-line explanation (for help text). */
export const STANDOUT_KINDS: Record<Standout['kind'], { label: string; help: string }> = {
  top: { label: 'Top performers', help: 'The biggest games by expected points added, plus any 300-yard passer or 100-yard rusher or receiver.' },
  breakout: { label: 'Breakouts', help: 'Far above his own average this season (earlier games only).' },
  nowhere: { label: 'Out of nowhere', help: 'A big game from a player with little role in earlier games this season.' },
  off_day: { label: 'Underperformers', help: 'A usually productive player far below his own average, with his usual workload.' },
  defense: { label: 'Defensive plays', help: 'Two or more sacks, an interception, a forced fumble or a defensive touchdown.' },
}
export const STANDOUT_ORDER: Standout['kind'][] = ['top', 'breakout', 'nowhere', 'off_day', 'defense']

/** Leader categories as the page names them, in display order, with the ranked stat's words. */
export const LEADER_CATEGORIES: { id: string; label: string }[] = [
  { id: 'passing', label: 'Passing' },
  { id: 'rushing', label: 'Rushing' },
  { id: 'receiving', label: 'Receiving' },
  { id: 'sacks', label: 'Sacks' },
  { id: 'interceptions', label: 'Interceptions' },
  { id: 'tackles', label: 'Tackles' },
]

/** A leader's season in box-score words, e.g. "2,816 yds, 19 TD, 7 INT" or "54 rec, 712 yds, 5 TD". */
export function leaderLine(cat: string, l: Leader): string {
  const s = l.stats
  const k = (v: number | undefined) => Math.round(n(v)).toLocaleString('en-US')
  switch (cat) {
    case 'passing': return `${k(s.passing_yards)} yds, ${k(s.passing_tds)} TD, ${k(s.passing_interceptions)} INT`
    case 'rushing': return `${k(s.carries)} car, ${k(s.rushing_yards)} yds, ${k(s.rushing_tds)} TD`
    case 'receiving': return `${k(s.receptions)} rec, ${k(s.receiving_yards)} yds, ${k(s.receiving_tds)} TD`
    case 'sacks': return `${num(s.def_sacks)} sacks, ${k(s.def_qb_hits)} QB hits`
    case 'interceptions': return `${k(s.def_interceptions)} INT, ${k(s.def_pass_defended)} passes defended`
    case 'tackles': return `${k(s.tackles)} tackles`
    default: return ''
  }
}

/** "62.3 yds a game" for yardage categories, nothing for counts. */
export function perGame(cat: string, l: Leader): string | null {
  return ['passing', 'rushing', 'receiving'].includes(cat) ? `${l.per_game.toFixed(1)} yds a game` : null
}
