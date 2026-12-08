/**
 * The game page's summary strip (ADR 0017): five tiles, each one statement a reader would want
 * first, linking to the tab that explains it. Pure functions over the contract so both cases are
 * unit-tested.
 *
 * Before kickoff: the pick, how it sits against the market, what drives the pick, and the key
 * absence (or the biggest edge when no one is out). How the approaches split lives on their tab.
 * After the game: upset or not, how the approaches did, whether the play matched the result, which
 * way the swing plays went, and the biggest surprise against a team's season.
 */
import type { Efficiency, Game, Meta, RetroGame, TeamRetro } from '../../data/contract'
import { pct, spreadLabel } from '../../lib/format'
import { countsAsEdge, edgePct, groupOf } from '../../lib/meta'
import { APPROACHES, HEADLINE, SHORT } from '../../lib/models'
import { theNameLower } from '../../lib/models'
import { deservedView, homeFieldPp, injuryRank, neutralDiscount, sortInjuries } from './helpers'
import { etStamp, fmtPts } from './line'

export type TabId = 'retro' | 'preview' | 'approaches' | 'tendencies' | 'details' | 'health' | 'news'

export type TileSpec = {
  id: string
  label: string
  value: string
  sub: string
  tab: TabId
  modelId?: string
  /** The team this tile is about, for its accent. */
  team?: string
}

const fav = (p: number, home: string, away: string) => (p >= 0.5 ? home : away)
const favPct = (p: number) => pct(p >= 0.5 ? p : 1 - p)
const one = (x: number) => Math.abs(x).toFixed(1)
/** Within 5 points of 50%: called a toss-up rather than an upset or a better side. */
const TOSS_UP = 0.05

/** Pure luck: the factors not marked partly skill (fumble recoveries, kicks, return plays). */
export const pureLuck = (t: TeamRetro) => Math.round(t.luck.filter((f) => !f.partly_skill).reduce((a, f) => a + f.swing_pts, 0) * 10) / 10

function winnerOf(g: Game): string | null {
  const m = g.result?.margin
  if (m == null || m === 0) return null
  return m > 0 ? g.home : g.away
}

export function summaryTiles(g: Game, meta: Meta, retro: RetroGame | null, headline: string = HEADLINE): TileSpec[] {
  if (g.result == null) return pregameTiles(g, meta, headline)
  return retro != null ? finishedTiles(g, retro) : finishedNoRetroTiles(g, meta, headline)
}

// ------------------------------------------------------------------------------------- shared

const marketP = (g: Game) => g.market?.p_home ?? g.models.market_baseline?.p_home ?? null
/** Which market line marketP read: the last one before kickoff, or (with no line file) the one locked with the approaches. */
const marketWhen = (g: Game) => (g.market?.p_home != null ? 'before kickoff' : 'at lock')

/** Upset or not, from the market's pregame view. */
function resultTile(g: Game, tab: TabId): TileSpec {
  const w = winnerOf(g)
  const mk = marketP(g)
  if (w == null) return { id: 'result', label: 'Result', value: 'Tie', sub: mk == null ? 'no market line' : `market had ${fav(mk, g.home, g.away)} ${favPct(mk)}`, tab }
  if (mk == null) return { id: 'result', label: 'Result', value: `${w} won`, sub: 'no market line', tab }
  const pW = w === g.home ? mk : 1 - mk
  if (Math.abs(pW - 0.5) < TOSS_UP) return { id: 'result', label: 'Result', value: 'Toss-up', sub: `${w} won; the market had it ${pct(pW)}`, tab }
  return pW < 0.5
    ? { id: 'result', label: 'Result', value: 'Upset', sub: `${w} won as a ${pct(pW)} underdog ${marketWhen(g)}`, tab, team: w }
    : { id: 'result', label: 'Result', value: 'Favorite won', sub: `${w} was ${pct(pW)} in the market ${marketWhen(g)}`, tab, team: w }
}

/** "Analyst, Student and You". */
const joinNames = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

/** How many approaches picked the winner, from the game file's picks. */
function approachesRight(g: Game): { right: string[]; n: number } {
  const w = winnerOf(g)
  const ps = APPROACHES.filter((a) => a !== 'you' && g.models[a]?.p_home != null) // the published four; yours is in the retro's table
  const right = w == null ? [] : ps.filter((a) => fav(g.models[a].p_home, g.home, g.away) === w)
  return { right: right.map((a) => SHORT[a]), n: ps.length }
}

// ------------------------------------------------------------------------------------- pregame

function pregameTiles(g: Game, meta: Meta, headline: string): TileSpec[] {
  const tiles: TileSpec[] = [pickTile(g, headline), marketTile(g, meta.generated_at, headline), factorTile(g, meta, headline)]
  const absence = absenceTile(g)
  tiles.push(absence ?? edgeTile(g, meta) ?? { id: 'absence', label: 'Key absence', value: 'None listed', sub: g.injuries.length ? 'no one out or doubtful' : 'no official report yet', tab: 'health' })
  const score = scoreTile(g)
  if (score) tiles.push(score)
  return tiles
}

/** The locked total split by the headline spread (ADR 0024): context beside the pick, not a pick. */
export function scoreTile(g: Game): TileSpec | null {
  const e = g.expected_score
  if (e == null) return null
  const mk = e.market_total == null ? 'no market total' : `market ${e.market_total.toFixed(1)}`
  const sub = `total ${e.total.toFixed(1)}, ${mk}`
  if (e.home == null || e.away == null) return { id: 'score', label: 'Expected score', value: `Total ${Math.round(e.total)}`, sub, tab: 'approaches' }
  const [hi, lo] = e.home >= e.away ? [g.home, g.away] : [g.away, g.home]
  const [a, b] = [Math.round(Math.max(e.home, e.away)), Math.round(Math.min(e.home, e.away))]
  return { id: 'score', label: 'Expected score', value: `${hi} ${a}–${b} ${lo}`, sub, tab: 'approaches', team: hi }
}

export function pickTile(g: Game, headline: string = HEADLINE): TileSpec {
  const p = g.models[headline]?.p_home
  if (p == null) return { id: 'pick', label: 'The pick', value: '–', sub: 'not scored yet', tab: 'approaches' }
  const sp = g.models[headline]?.spread_home
  const spread = sp == null ? '' : `, ${spreadLabel(sp, g.home, g.away)}`
  return { id: 'pick', label: 'The pick', value: `${fav(p, g.home, g.away)} ${favPct(p)}`, sub: `${headline === 'you' ? 'your line (unofficial)' : `${theNameLower(headline)}'s line`}${spread}`, tab: 'approaches', modelId: headline, team: fav(p, g.home, g.away) }
}

/** The line's date when it is more than 3 days older than the site data (lines for later weeks lag). */
function lineAge(asOf: string | null | undefined, now: string): string {
  if (!asOf) return ''
  const days = (Date.parse(now) - Date.parse(asOf)) / 86_400_000
  if (!(days > 3)) return ''
  return ` · line from ${new Date(asOf).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })}`
}

export function marketTile(g: Game, now: string, headline: string = HEADLINE): TileSpec {
  const mk = marketP(g)
  const p = g.models[headline]?.p_home
  const line = g.market?.spread_home
  const mkText = mk == null
    ? 'no market line yet'
    : `market ${fav(mk, g.home, g.away)} ${favPct(mk)}${line != null && Math.abs(line) >= 0.25 ? `, ${line > 0 ? g.home : g.away} −${fmtPts(Math.abs(line))} (books' average${g.market?.as_of ? `, ${etStamp(g.market.as_of)}` : ''})` : ''}${lineAge(g.market?.as_of, now)}`
  if (mk == null || p == null) return { id: 'market', label: 'vs the market', value: '–', sub: mkText, tab: 'approaches' }
  const d = Math.round(100 * (p - mk))
  if (fav(p, g.home, g.away) !== fav(mk, g.home, g.away)) return { id: 'market', label: 'vs the market', value: 'Other side', sub: mkText, tab: 'approaches' }
  if (Math.abs(d) < 3) return { id: 'market', label: 'vs the market', value: 'In line', sub: mkText, tab: 'approaches' }
  return { id: 'market', label: 'vs the market', value: `${Math.abs(d)} pts more on ${d > 0 ? g.home : g.away}`, sub: mkText, tab: 'approaches' }
}

/** The group (or home field) that moves the headline line most. */
export function factorTile(g: Game, meta: Meta, headline: string = HEADLINE): TileSpec {
  const c = g.contributions[headline]
  if (!c) return { id: 'factor', label: 'Biggest factor', value: '–', sub: 'no breakdown', tab: 'preview' }
  // the neutral-site discount sits on home field, as on the Preview chart
  const items = [
    { name: 'Home field', pp: homeFieldPp(g, c) ?? 0 },
    ...Object.entries(c.groups).map(([id, x]) => ({ name: groupOf(meta, id)?.name ?? id, pp: (x.pp ?? 0) - (id === 'venue_weather' ? neutralDiscount(g, c) : 0) })),
  ]
  const top = items.reduce((a, b) => (Math.abs(b.pp) > Math.abs(a.pp) ? b : a))
  // at a neutral site, home field's parts: "(7.0, less 4.9 for a neutral site)"
  const off = neutralDiscount(g, c)
  const parts = top.name === 'Home field' && off !== 0 && c.home_field_pp != null ? ` (${c.home_field_pp.toFixed(1)}, less ${Math.abs(off).toFixed(1)} for a neutral site)` : ''
  return { id: 'factor', label: 'Biggest factor', value: top.name, sub: `${Math.abs(top.pp).toFixed(1)} win-chance pts toward ${top.pp >= 0 ? g.home : g.away}${parts}, ${headline === 'you' ? 'your line' : SHORT[headline]}`, tab: 'preview', team: top.pp >= 0 ? g.home : g.away }
}

/** Position weight for "key": the injury file has no importance field, so the position stands in for it. */
const POS_RANK: [RegExp, number][] = [[/^QB$/, 0], [/^(WR|RB|TE|FB)$/, 1], [/^(T|G|C|OT|OG|OL|LT|RT)$/, 2], [/^(K|P|LS)$/, 4]]
const posRank = (pos: string | null) => POS_RANK.find(([re]) => re.test(pos ?? ''))?.[1] ?? 3
/** Long-term lists (IR, PUP, NFI) were already missing for weeks; they're not this week's news. */
const LONG_TERM = /\b(ir|pup|nfi)\b|reserve/i

type AbsenceRow = { team: string; player: string; pos: string | null; status: string }

/** This week's absences: out before doubtful, then by position (QB, skill, line, defense, specialists). Shared with the slate cards. */
export function topAbsence<T extends AbsenceRow>(injuries: T[]): { top: T; count: number } | null {
  const out = sortInjuries(injuries.filter((i) => injuryRank(i.status) <= 1 && !LONG_TERM.test(i.status))).sort(
    (a, b) => posRank(a.pos) - posRank(b.pos) || injuryRank(a.status) - injuryRank(b.status),
  )
  return out.length === 0 ? null : { top: out[0], count: out.length }
}

function absenceTile(g: Game): TileSpec | null {
  const a = topAbsence(g.injuries)
  if (!a) return null
  const i = a.top
  return { id: 'absence', label: 'Key absence', value: i.player, sub: `${i.team}${i.pos ? ` ${i.pos}` : ''}, ${i.status.toLowerCase()}${a.count > 1 ? ` · +${a.count - 1} more` : ''}`, tab: 'health', team: i.team }
}

type EdgeMap = Record<string, { favors: string | null; strength_pct: number | null }>

/** The strongest edge that counts as one (`countsAsEdge`). Shared with the slate cards. */
export function topEdge(edges: EdgeMap, meta: Meta, neutral = false): { id: string; favors: string; strength_pct: number } | null {
  const best = Object.entries(edges)
    .filter(([id, e]) => e.favors && e.strength_pct != null && countsAsEdge(meta, id, neutral))
    .sort(([, a], [, b]) => (b.strength_pct ?? 0) - (a.strength_pct ?? 0))[0]
  return best ? { id: best[0], favors: best[1].favors as string, strength_pct: best[1].strength_pct as number } : null
}

function edgeTile(g: Game, meta: Meta): TileSpec | null {
  const e = topEdge(g.edges, meta, g.neutral_site)
  if (!e) return null
  return { id: 'edge', label: 'Biggest edge', value: `${e.favors} ${groupOf(meta, e.id)?.name ?? e.id}`, sub: `bigger than ${edgePct(e.strength_pct)}% of matchups`, tab: 'preview', team: e.favors }
}

// ------------------------------------------------------------------------------------ finished

function finishedTiles(g: Game, r: RetroGame): TileSpec[] {
  const approaches = r.predictions.filter((p) => p.kind === 'approach')
  const right = approaches.filter((p) => p.right)
  const best = r.predictions.find((p) => p.best)
  const pl = r.played_like
  const plP = pl.favored === r.home ? pl.p_home : 1 - pl.p_home
  const tie = winnerOf(g) == null
  const right_ = {
    id: 'right', label: 'Approaches right', tab: 'retro' as const,
    value: tie || approaches.length === 0 ? '–' : `${right.length} of ${approaches.length}`,
    sub: [tie ? 'a tie' : null, best ? `best read: ${best.label.replace(/^The /, '')}` : 'no approach forecasts'].filter(Boolean).join(' · '),
    modelId: best?.model_id,
  }
  const tiles: TileSpec[] = [
    resultTile(g, 'retro'),
    deservedTile(r) ?? (plP - 0.5 < TOSS_UP
      ? { id: 'played', label: 'Played like', tab: 'retro', value: 'About even', sub: `${pl.favored} ${pct(plP)} by efficiency` }
      : {
          id: 'played', label: 'Played like', tab: 'retro', team: pl.favored,
          value: `${pl.favored} ${pct(plP)}`,
          sub: pl.matches_result == null ? 'the better side; a tie' : pl.matches_result ? 'the better side, and won' : 'the better side, but lost',
        }),
    swingTile(r),
  ]
  const s = surpriseTile(r)
  if (s) tiles.push(s)
  tiles.push(right_) // the game first, the approaches last
  return tiles
}

/** Deserved to win (retro schema 8); null on an older retro, which keeps the played-like tile. */
function deservedTile(r: RetroGame): TileSpec | null {
  const v = deservedView(r)
  if (!v) return null
  const { d } = v
  return {
    id: 'played', label: 'Deserved to win', tab: 'retro', team: v.tossUp ? undefined : d.winner,
    value: v.tossUp ? 'Toss-up' : `${d.winner} ${v.pWinner}%`,
    sub: d.matches_result == null ? `${v.plays} on the plays; a tie` : d.matches_result ? `${v.plays} on the plays, and won` : `${v.plays} on the plays, but lost`,
  }
}

/**
 * With the meter on the page the swing plays' pure luck is part of "Deserved to win": the tile says which
 * way the bounces went. Older retros keep the swing tile: the net between the teams, and each team's own
 * pure luck underneath (a net there read as a contradiction in two site walks).
 */
function swingTile(r: RetroGame): TileSpec {
  const side = (x: number) => (x >= 0 ? r.home : r.away)
  if (r.deserved) {
    const luck = Math.round((pureLuck(r.teams.home) - pureLuck(r.teams.away)) * 10) / 10
    const even = Math.abs(luck) < 0.5
    return {
      id: 'swing', label: 'Luck', tab: 'retro', team: even ? undefined : side(luck),
      value: even ? 'Even' : `${side(luck)} +${one(luck)} pts`,
      sub: 'fumble bounces, kicks, returns',
    }
  }
  const net = r.teams.home.luck_net - r.teams.away.luck_net
  const signed = (x: number) => `${x < 0 ? '−' : '+'}${one(x)}`
  return {
    id: 'swing', label: 'Swing plays', tab: 'retro', team: Math.abs(net) < 1 ? undefined : side(net),
    value: Math.abs(net) < 1 ? 'Even' : `${side(net)} +${one(net)} pts net`,
    sub: `pure luck ${r.away} ${signed(pureLuck(r.teams.away))}, ${r.home} ${signed(pureLuck(r.teams.home))}`,
  }
}

const SURPRISE: Record<string, string> = {
  off_epa_play: 'offense', off_epa_dropback: 'passing', off_epa_rush: 'running',
  def_epa_play: 'defense', def_epa_dropback: 'pass defense', def_epa_rush: 'run defense',
}

/**
 * The unit that played furthest from its season level, measured against the league's spread of
 * teams (the p10–p90 band) so a metric with a wide range doesn't win by default.
 */
function surpriseTile(r: RetroGame): TileSpec | null {
  let top: { team: string; e: Efficiency; z: number } | null = null
  for (const t of [r.teams.away, r.teams.home]) {
    for (const e of t.efficiency) {
      if (!(e.metric in SURPRISE) || e.game == null || e.season == null) continue
      const width = e.league_lo != null && e.league_hi != null ? e.league_hi - e.league_lo : null
      if (!width) continue
      const z = (e.game - e.season) / width
      if (!top || Math.abs(z) > Math.abs(top.z)) top = { team: t.team, e, z }
    }
  }
  if (!top) return null
  const d = top.e.game! - top.e.season!
  const better = (d > 0) === top.e.higher_is_better
  const per = top.e.metric.includes('dropback') ? 'a dropback' : top.e.metric.includes('rush') ? 'a rush' : 'a play'
  return {
    id: 'surprise', label: 'Biggest surprise', tab: 'retro', team: top.team,
    value: `${top.team} ${SURPRISE[top.e.metric]}`,
    sub: `${better ? 'better' : 'worse'} than its season by ${Math.abs(d).toFixed(2)} EPA ${per}`,
  }
}

/** A final game whose retro isn't built yet: what can be said from the game file. */
function finishedNoRetroTiles(g: Game, meta: Meta, headline: string): TileSpec[] {
  const { right, n } = approachesRight(g)
  const tie = winnerOf(g) == null
  return [
    resultTile(g, 'approaches'),
    tie || n === 0
      ? { id: 'right', label: 'Approaches right', value: '–', sub: tie ? 'a tie' : 'no approach forecasts', tab: 'approaches' }
      : { id: 'right', label: 'Approaches right', value: `${right.length} of ${n}`, sub: right.length ? joinNames(right) : 'none picked the winner', tab: 'approaches' },
    pickTile(g, headline),
    factorTile(g, meta, headline),
    { id: 'pending', label: 'Retrospective', value: 'Coming', sub: 'built the morning after a game', tab: 'approaches' },
  ]
}
