/** Pure helpers for the Game page (port of nfl.ui.game_helpers). */
import type { DriveTip } from '../../charts'
import type { Contribution, DeservedFactor, HealthStarter, Narrative, Drive, Efficiency, Game, GradedPick, Meta, RetroGame, Tendency, WpPlay, WpSeries } from '../../data/contract'
import { fmtEff, fmtUnit, kickoffEt, pct } from '../../lib/format'
import { countsAsEdge, edgePct, groupOf, helpFor, isContextOnly, memberOf } from '../../lib/meta'
import { LINES, SHORT } from '../../lib/models'

export const QB_STATUS: Record<number, string> = { 0: 'healthy starter', 1: 'questionable / limited / new', 2: 'backup or unknown' }

export function ordinal(n: number): string {
  const r = Math.round(n)
  const v = r % 100
  if (v >= 11 && v <= 13) return `${r}th`
  return `${r}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[r % 10] ?? 'th'}`
}

/** Row order for the line picker: the model, then the reader's own (M35; the personas are on Build). */
export const contribOrder = (contrib: Record<string, Contribution>) =>
  LINES.filter((m) => m in contrib)

/** The market, the model, the reader's line, then Elo as a reference (global is diagnostic, the personas are on Build). */
export function dotModels(models: Game['models']): string[] {
  return ['market_baseline', ...LINES, 'elo_v0'].filter((m) => models[m]?.p_home != null)
}

// ------------------------------------------------------------------------------ contributions

export type ContribItem = { id: string; name: string; help: string; pp: number }

/** Home field first, then groups in registry order. */
export function contributionItems(cm: Contribution, meta: Meta): ContribItem[] {
  const order = meta.groups.groups.map((g) => g.id)
  const idx = (k: string) => (order.includes(k) ? order.indexOf(k) : 99)
  const items: ContribItem[] = [
    { id: 'home_field', name: 'Home field', help: 'The built-in edge the home team gets before anything else is considered.', pp: cm.home_field_pp ?? 0 },
  ]
  for (const k of Object.keys(cm.groups).sort((a, b) => idx(a) - idx(b))) {
    items.push({ id: k, name: groupOf(meta, k)?.name ?? k.replace(/_/g, ' '), help: helpFor(meta, k), pp: cm.groups[k].pp ?? 0 })
  }
  return items
}

/** Per-feature win-probability points inside a group, biggest first. */
export function featureContribRows(group: Contribution['groups'][string], meta: Meta) {
  return Object.entries(group.features)
    .filter((e): e is [string, number] => e[1] != null)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .map(([f, pp]) => ({ feature: f, label: featureLabel(meta, f), help: helpFor(meta, f), pp }))
}

/**
 * One line's push per group with the features inside each, for the expandable bars (LeanBars). On a
 * neutral site the neutral-site discount moves from Venue & weather onto Home field, as on the Preview.
 */
export function leanRows(g: Game, meta: Meta, id: string): { id: string; name: string; help: string; pp: number; features: { feature: string; label: string; help: string; pp: number }[] }[] {
  const cm = g.contributions[id]
  if (!cm) return []
  const disc = neutralDiscount(g, cm)
  return contributionItems(cm, meta).map((i) => {
    const grp = i.id === 'home_field' ? null : cm.groups[i.id]
    let features = grp ? featureContribRows(grp, meta) : []
    let pp = i.pp
    if (disc && i.id === 'home_field') pp += disc
    if (disc && i.id === 'venue_weather') {
      pp -= disc
      features = features.filter((f) => f.feature !== 'environment.neutral_site')
    }
    return { id: i.id, name: i.name, help: i.help, pp, features }
  })
}

export function featureLabel(meta: Meta, feature: string): string {
  return memberOf(meta, feature)?.label ?? feature.split('.').slice(1).join('.').replace(/_/g, ' ') ?? feature
}

// -------------------------------------------------------------------------------------- preview

export type PreviewRow = { id: string; name: string; help: string; edge: string; pct: number | null; pp: number | null; overlay: number | null }

/** "JAX, 90th pct"; a matchup in the bottom tenth of all edges reads as even, whichever way it leans. */
function edgeLabel(e: Game['edges'][string] | undefined): string {
  if (!e) return ''
  return !e.favors || e.strength_pct == null || e.strength_pct < 10 ? 'about even' : `${e.favors}, ${ordinal(edgePct(e.strength_pct))} pct`
}

/** The fit's home bonus is a constant, and the neutral-site discount sits in Venue & weather. Read apart,
 * a neutral game shows a full home edge; so wherever home field is a row or a tile, that discount moves
 * onto it (display only: the model's numbers are unchanged). */
export const neutralDiscount = (g: Pick<Game, 'neutral_site'>, c: Contribution | undefined) =>
  g.neutral_site ? (c?.groups.venue_weather?.features['environment.neutral_site'] ?? 0) : 0
export const homeFieldPp = (g: Pick<Game, 'neutral_site'>, c: Contribution | undefined) =>
  c?.home_field_pp == null ? null : c.home_field_pp + neutralDiscount(g, c)

/**
 * Home field, then the groups in registry order. `pp` is the Global fit (what history says the edge
 * is worth); `overlay` is the chosen approach on the same row. A group neither side has is no row,
 * so `meta.groups` decides what appears: new groups show up and zeroed ones go with no change here.
 */
export function previewRows(g: Game, meta: Meta, approach: string | null): PreviewRow[] {
  const base = g.contributions.global
  const over = approach ? g.contributions[approach] : undefined
  if (!base) return []
  const discount = (c: Contribution | undefined) => neutralDiscount(g, c)
  const homeField = (c: Contribution | undefined) => homeFieldPp(g, c)
  const rows: PreviewRow[] = [{
    id: 'home_field', name: 'Home field',
    help: g.neutral_site ? 'A neutral site: the usual home edge after the neutral-site discount, as each reading prices it.' : 'The built-in edge the home team gets before anything else is considered.',
    edge: g.neutral_site ? 'neutral site' : `${g.home} at home`, pct: null, pp: homeField(base) ?? 0, overlay: homeField(over),
  }]
  for (const { id, name } of meta.groups.groups) {
    if (isContextOnly(meta, id)) continue
    const venue = id === 'venue_weather'
    const pp = base.groups[id]?.pp == null ? null : (base.groups[id].pp as number) - (venue ? discount(base) : 0)
    const overlay = over?.groups[id]?.pp == null ? null : (over.groups[id].pp as number) - (venue ? discount(over) : 0)
    if (pp == null && !overlay) continue
    const edge = countsAsEdge(meta, id, g.neutral_site) ? g.edges[id] : undefined
    rows.push({ id, name, help: helpFor(meta, id), edge: edgeLabel(edge), pct: edge?.strength_pct ?? null, pp, overlay })
  }
  return rows
}

/** "Followed a 12.5-point line move toward JAX": the Sharp's market read, in raw points; null when the line barely moved. */
export function lineMoveChip(g: Game): string | null {
  const v = g.features['market.line_move_pts']?.game
  if (v == null || Math.abs(v) < 1) return null
  const n = Math.abs(v)
  const article = /^(8|11|18)(\.|$)/.test(String(n)) ? 'an' : 'a'
  return `Followed ${article} ${n}-point line move toward ${v > 0 ? g.home : g.away}`
}

export type LiveReading = { feature: string; label: string; help: string; game: string | null; away: string | null; home: string | null }
export type LiveGroup = { id: string; name: string; help: string; readings: LiveReading[] }

/**
 * The groups history can't price (Market behavior, Buzz: live only, so the all-history fit has no
 * bar for them), as their raw readings for this game. Any group an approach weighs that the fit
 * left out lands here, so a new live-only group shows up with no change. A reading nobody took is
 * null; a group with no readings at all still appears, saying so.
 */
export function liveOnlyGroups(g: Game, meta: Meta): LiveGroup[] {
  const base = g.contributions.global
  if (!base) return []
  const out: LiveGroup[] = []
  for (const grp of meta.groups.groups) {
    if (isContextOnly(meta, grp.id) || base.groups[grp.id]?.pp != null) continue
    const readings = grp.members.map((m) => {
      const v = g.features[m.feature]
      const val = (x: number | null | undefined) => (x == null ? null : fmtUnit(x, m.unit).replace(/^-/, '−'))
      let game: string | null = null
      if (v?.game != null) {
        // game-level readings lean toward a side: a line move in points, a share of bets on the home team
        if (m.unit === 'points') game = Math.abs(v.game) < 0.05 ? 'no move' : `${Math.abs(v.game).toFixed(1)} pts toward ${v.game > 0 ? g.home : g.away}`
        else if (m.unit === 'pct' && m.feature.endsWith('_home')) game = `${pct(v.game)} on ${g.home}`
        else game = val(v.game)
      }
      return { feature: m.feature, label: m.label, help: helpFor(meta, m.feature), game, away: val(v?.away), home: val(v?.home) }
    })
    out.push({ id: grp.id, name: grp.name, help: helpFor(meta, grp.id), readings })
  }
  return out
}

/** One live reading as a bar: `lean` in -1..1 on the reading's own scale (positive toward home),
 * `text` the reading in its own units (for a per-team reading, the gap toward the higher team; `both`
 * has the two values). */
export type LiveBar = { feature: string; label: string; group: string; help: string; lean: number | null; text: string | null; toward: string | null; both: string | null }

/** How far a reading has to go to fill its bar: a 3-point line move, 25 points of public betting
 * past even, the whole -1..1 or 0..1 range of a narrative reading. */
const LIVE_RANGE: Record<string, number> = { points: 3, pct: 0.25 }

/**
 * The live readings as bars beside the history-priced ones (Austin, 2026-11-07): each on its own
 * scale, toward the side it leans, labelled in its own units. No line move is a 0.0 pts bar.
 */
export function liveBars(g: Game, meta: Meta): LiveBar[] {
  const base = g.contributions.global
  if (!base) return []
  const out: LiveBar[] = []
  const clamp = (v: number) => Math.max(-1, Math.min(1, v))
  for (const grp of meta.groups.groups) {
    if (isContextOnly(meta, grp.id) || base.groups[grp.id]?.pp != null) continue
    for (const m of grp.members) {
      const v = g.features[m.feature]
      const val = (x: number) => fmtUnit(x, m.unit).replace(/^-/, '−')
      let lean: number | null = null
      let text: string | null = null
      let both: string | null = null
      if (v?.game != null) {
        if (m.unit === 'points') {
          lean = Math.abs(v.game) < 0.05 ? 0 : clamp(v.game / LIVE_RANGE.points)
          text = `${Math.abs(v.game) < 0.05 ? '0.0' : Math.abs(v.game).toFixed(1)} pts`
        } else if (m.unit === 'pct' && m.feature.endsWith('_home')) {
          lean = clamp((v.game - 0.5) / LIVE_RANGE.pct)
          text = v.game >= 0.5 ? `${pct(v.game)} on ${g.home}` : `${pct(1 - v.game)} on ${g.away}`
        } else {
          lean = clamp(v.game)
          text = val(v.game)
        }
      } else if (v?.home != null && v?.away != null) {
        // one reading per team: the bar and its label are the gap, toward the higher team
        const d = v.home - v.away
        lean = clamp(d / (LIVE_RANGE[m.unit ?? ''] ?? 1))
        const gap = m.unit === 'pct' ? val(Math.abs(d)) : Math.abs(d).toFixed(1)
        text = Math.abs(d) < 0.05 ? 'even' : `${d > 0 ? g.home : g.away} +${gap}`
        both = `${g.away} ${val(v.away)}, ${g.home} ${val(v.home)}`
      }
      out.push({ feature: m.feature, label: m.label, group: grp.name, help: helpFor(meta, m.feature),
                 lean, text, both, toward: lean == null || lean === 0 ? null : lean > 0 ? g.home : g.away })
    }
  }
  return out
}

/** Show the live-only readings once the week's narrative pass has filled at least one (Austin,
 * 2026-11-07): before that the table is a column of "no reading yet" beside a line-move reading the
 * line section already covers. */
export function liveReady(groups: LiveGroup[]): boolean {
  return groups.some((grp) => grp.readings.some((r) => r.feature.startsWith('narrative.') && (r.game != null || r.away != null || r.home != null)))
}

/** Does this line weigh the feature? The line move counts whenever the line has a Market behavior
 * group (its feature list is empty when the line hasn't moved). */
export function usesFeature(cm: Contribution | undefined, feature: string): boolean {
  if (!cm) return false
  if (feature === 'market.line_move_pts' && cm.groups.market) return true
  return Object.values(cm.groups).some((x) => feature in x.features)
}

/**
 * The week's live readings a line doesn't weigh (Austin, 2026-12-11: public bets, sentiment, hype), as
 * text: they sit apart from the bars so they never read as part of the pick. Only readings the week
 * produced.
 */
export function outsideModel(g: Game, meta: Meta, line: string): LiveBar[] {
  const cm = g.contributions[line]
  return liveBars(g, meta).filter((b) => b.text != null && !usesFeature(cm, b.feature))
}

/** "line moved 1.5 pts toward KC", the sub-label of the Market behavior bar. */
export function lineMoveWords(g: Game): string {
  const v = g.features['market.line_move_pts']?.game
  if (v == null) return 'no line yet'
  if (Math.abs(v) < 0.05) return "the line hasn't moved"
  return `line moved ${Math.abs(v).toFixed(1)} pts toward ${v > 0 ? g.home : g.away}`
}

// -------------------------------------------------------------------------------------- retro

export type SwingRow = { key: string; label: string; value: number; teams: { team: string; swing: number; sentence: string }[] }

/**
 * The swing factors with both teams on one bar, so the opponent's missed kick reads as your gain:
 * value = home's swing minus away's, toward home when positive. Split as the record flags them:
 * variance also reflects how a team played, pure luck doesn't. Factors nobody moved are left out.
 */
export function swingRows(r: RetroGame): { variance: SwingRow[]; pure: SwingRow[]; net: number } {
  const { home, away } = r.teams
  const rows = home.luck.flatMap((h) => {
    const a = away.luck.find((x) => x.factor === h.factor)
    const swing = a?.swing_pts ?? 0
    if (h.swing_pts === 0 && swing === 0) return []
    const row: SwingRow = {
      key: h.factor, label: h.label, value: Math.round((h.swing_pts - swing) * 10) / 10,
      teams: [{ team: away.team, swing, sentence: a?.sentence ?? '' }, { team: home.team, swing: h.swing_pts, sentence: h.sentence }],
    }
    return [{ row, skill: h.partly_skill }]
  })
  return {
    variance: rows.filter((x) => x.skill).map((x) => x.row),
    pure: rows.filter((x) => !x.skill).map((x) => x.row),
    net: Math.round((home.luck_net - away.luck_net) * 10) / 10,
  }
}

/** "GB won 5 of 8 phases", or "of 7 contested phases" when a phase had no leader; a tie between the teams says so. */
export function phaseSummary(r: RetroGame): string {
  const home = r.phases.filter((p) => p.leader === 'home').length
  const away = r.phases.filter((p) => p.leader === 'away').length
  if (home === away) return `${r.away} and ${r.home} split the phases ${home}–${away}`
  // a phase with no leader isn't a win for either side, so say the count is of the ones that were contested
  const total = home + away < r.phases.length ? `${home + away} contested phases` : `${r.phases.length} phases`
  return `${home > away ? r.home : r.away} won ${Math.max(home, away)} of ${total}`
}

// ------------------------------------------------------------------------------ deserved to win

/** The meter's winner chance as shown: a whole percent held inside 1–99 (one game never proves 100). */
export const meterPct = (p: number) => Math.min(99, Math.max(1, Math.round(100 * p)))
export const DESERVED_TOSS_UP = 0.6

/** A factor's value as the page prints it. */
export function deservedValue(f: DeservedFactor, v: number | null): string {
  if (v == null) return '–'
  if (f.factor === 'efficiency') return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`
  if (f.factor === 'giveaways') return `${v.toFixed(1)} pts`
  return pct(v)
}

/** "MIN by 8.9", or "even" under a tenth of a point. */
export const bySide = (m: number, home: string, away: string, digits = 1) =>
  Math.abs(m) < 0.05 ? 'even' : `${m > 0 ? home : away} by ${Math.abs(m).toFixed(digits)}`

/** The meter's numbers for the page, or null on a retro from before schema 8. */
export function deservedView(r: RetroGame) {
  const d = r.deserved
  if (!d) return null
  const pW = d.winner === r.home ? d.p_home : 1 - d.p_home
  const gap = d.gap_home
  return {
    d,
    pWinner: meterPct(pW),
    pHome: meterPct(d.p_home),
    tossUp: pW < DESERVED_TOSS_UP,
    plays: bySide(d.margin_home, r.home, r.away),
    final: bySide(r.result.margin, r.home, r.away, 0),
    rest: Math.abs(gap) < 1 ? 'within a point of the plays' : `${gap > 0 ? r.home : r.away} +${Math.abs(gap).toFixed(1)}`,
    // only what the meter adds up; success rate and third-down share live in Efficiency
    weighted: d.factors.filter((f) => f.weighted),
    garbage: d.garbage_clock
      ? `Garbage time from ${d.garbage_clock}; ${d.snaps_full} of ${d.snaps} snaps counted in full.`
      : d.snaps_full < d.snaps
        ? `${d.snaps_full} of ${d.snaps} snaps counted in full; the rest came with the game nearly decided.`
        : 'No garbage time: every snap counted in full.',
  }
}

/** Metrics where garbage time can flatter or hide a unit, in the order a tie is broken. */
const GARBAGE_METRICS = ['epa_dropback', 'epa_play', 'epa_rush', 'success']
/** Below this share of the league's typical range, the every-snap value isn't worth a sentence. */
export const GARBAGE_MIN_GAP = 0.25

/**
 * Where garbage time moved a number most: the offense metric whose every-snap value is furthest
 * from the weighted one, measured against the league's range. Null when nothing moved enough
 * (or on a retro from before schema 8).
 */
export function garbageLede(r: RetroGame): string | null {
  let top: { team: string; e: Efficiency; z: number } | null = null
  for (const t of [r.teams.away, r.teams.home]) {
    for (const e of t.efficiency) {
      const m = e.metric.replace(/^off_/, '')
      if (e.unit_side !== 'off' || !GARBAGE_METRICS.includes(m) || e.game == null || e.game_all == null) continue
      const width = e.league_lo != null && e.league_hi != null ? e.league_hi - e.league_lo : null
      if (!width) continue
      const z = Math.abs(e.game_all - e.game) / width
      if (z >= GARBAGE_MIN_GAP && (!top || z > top.z)) top = { team: t.team, e, z }
    }
  }
  if (!top) return null
  const { e } = top
  const flattered = (e.game_all! > e.game!) === e.higher_is_better
  // "Success rate" -> "success rate", but "EPA per dropback" keeps its capitals
  const what = /^[A-Z][a-z]/.test(e.label) ? e.label.charAt(0).toLowerCase() + e.label.slice(1) : e.label
  return `Garbage time ${flattered ? 'flattered' : 'hid'} ${top.team}'s ${what}: ${fmtEff(e.game, e.unit)} while the game was in doubt, ${fmtEff(e.game_all, e.unit)} counting every snap in full.`
}

/** The played-like verdict step by step, in win chances; null on a retro from before schema 3. */
export function playedLikeSteps(r: RetroGame) {
  const { home_epa: h, away_epa: a, home_success: hs, away_success: as, p_base: base, p_home: p } = r.played_like
  if (h == null || a == null || hs == null || as == null || base == null) return null
  const leader = h >= a ? r.home : r.away
  const gap = Math.abs(h - a)
  return {
    homeEpa: fmtUnit(h, 'epa'), awayEpa: fmtUnit(a, 'epa'), homeSuccess: pct(hs), awaySuccess: pct(as),
    sentence: `Before any plays, the home side wins ${pct(base)} of the time. ${leader}'s edge of ${gap.toFixed(3)} EPA a play moves ${r.home} to ${pct(p)}.`,
  }
}

// ---------------------------------------------------------------------------------------- edges

export function edgeRows(edges: Game['edges'], meta: Meta, neutral = false) {
  const rows = []
  const none: string[] = []
  for (const [id, e] of Object.entries(edges)) {
    if (!countsAsEdge(meta, id, neutral)) continue
    const name = groupOf(meta, id)?.name ?? id
    if (!e.favors || e.strength_pct == null) {
      none.push(name)
      continue
    }
    rows.push({
      id, name, help: helpFor(meta, id), favors: e.favors, pct: e.strength_pct,
      sentence: `${e.favors}'s ${name} edge is bigger than ${edgePct(e.strength_pct)}% of matchups`,
    })
  }
  return { rows: rows.sort((a, b) => b.pct - a.pct), none }
}

// ------------------------------------------------------------------------------- tale of the tape

/** `band` is set only when the row can be drawn on the league's range: a team feature with two values and a real spread. */
export type TapeBand = { lo: number; q1: number; med: number; q3: number; hi: number; homeV: number; awayV: number; stands: boolean; flip: boolean }
export type TapeRow = { feature: string; label: string; help: string; home: string; away: string; unit: string | undefined; band: TapeBand | null }
export type TapeGroup = { id: string; name: string; help: string; rows: TapeRow[] }

/** The two teams on the league's band; `stands` when their gap is wider than the league's middle half. */
function tapeBand(f: string, d: Game['features'][string], meta: Meta): TapeBand | null {
  const b = meta.feature_bands[f]
  const m = memberOf(meta, f)
  const unit = m?.unit
  const { home, away } = d
  if (!b || home == null || away == null || unit === 'flag' || !(b.q3 > b.q1) || !(b.hi > b.lo)) return null
  return { ...b, homeV: home, awayV: away, stands: Math.abs(home - away) > b.q3 - b.q1, flip: (m?.sign ?? 1) < 0 }
}

/** heading -> groups -> formatted rows, registry order; features with no values are skipped. */
export function tape(features: Game['features'], meta: Meta): { heading: string; groups: TapeGroup[] }[] {
  const byGroup = new Map<string, TapeRow[]>()
  for (const [f, d] of Object.entries(features)) {
    const { home, away, game } = d
    if (home == null && away == null && game == null) continue
    const unit = memberOf(meta, f)?.unit
    const gid = d.group ?? memberOf(meta, f)?.group ?? 'other'
    const rows = byGroup.get(gid) ?? []
    rows.push({
      feature: f, label: featureLabel(meta, f), help: helpFor(meta, f),
      home: fmtUnit(home ?? game, unit), away: fmtUnit(away ?? game, unit), unit, band: tapeBand(f, d, meta),
    })
    byGroup.set(gid, rows)
  }
  const out = new Map<string, TapeGroup[]>()
  const seen = new Set<string>()
  for (const g of meta.groups.groups) {
    const rows = byGroup.get(g.id)
    if (!rows) continue
    out.set(g.heading, [...(out.get(g.heading) ?? []), { id: g.id, name: g.name, help: g.description, rows }])
    seen.add(g.id)
  }
  for (const [id, rows] of byGroup) {
    if (!seen.has(id)) out.set('Other', [...(out.get('Other') ?? []), { id, name: id.replace(/_/g, ' '), help: '', rows }])
  }
  return [...out].map(([heading, groups]) => ({ heading, groups }))
}

// ------------------------------------------------------------------------------------ tendencies

export type TendRow = { key: string; label: string; help: string; unit: string; a: number | null; b: number | null; league: number | null; n: number }
/** `note` is set only for blocks with no pairing (the teams are compared head to head); paired blocks need none. */
export type TendBlock = { key: string; title: string; note?: string; aName: string; bName: string; aColor: string; bColor: string; rows: TendRow[] }

const AWAY_COLOR = 'var(--team-away)'
const HOME_COLOR = 'var(--team-home)'

const find = (rows: Tendency[], team_side: string, side: string, metric: string, situation: string) =>
  rows.find((r) => r.team_side === team_side && r.side === side && r.metric === metric && r.situation === situation)

/**
 * Dumbbell blocks for one situation. Metrics that have a `pair` in meta (offense metric with its
 * defensive counterpart) become matchup blocks: team A's offense vs team B's defense, one block per
 * direction. Unpaired metrics have no counterpart, so they compare the two teams directly: one
 * block of offensive habits, one of defensive habits.
 */
export function tendencyBlocks(tend: Tendency[], meta: Meta, situation: string, home: string, away: string): TendBlock[] {
  const metrics = Object.entries(meta.tendency_metrics)
  const row = (id: string, a: Tendency | undefined, b: Tendency | undefined): TendRow | null => {
    if (!a && !b) return null
    const m = meta.tendency_metrics[id]
    return {
      key: id, label: m.label, help: m.help, unit: m.unit, a: a?.rate ?? null, b: b?.rate ?? null,
      league: (a ?? b)?.league_rate ?? null, n: Math.min(a?.n ?? Infinity, b?.n ?? Infinity),
    }
  }
  const nn = (rs: (TendRow | null)[]) => rs.filter((r): r is TendRow => r != null && (r.a != null || r.b != null))
  const blocks: TendBlock[] = []
  for (const [offTeam, offSide, defTeam, defSide] of [[away, 'away', home, 'home'], [home, 'home', away, 'away']] as const) {
    const rows = nn(
      metrics
        .filter(([, m]) => m.side === 'off' && m.pair)
        .map(([id, m]) => {
          const r = row(id, find(tend, offSide, 'off', id, situation), find(tend, defSide, 'def', m.pair as string, situation))
          return r && { ...r, help: `${m.help} Defense counterpart: ${meta.tendency_metrics[m.pair as string]?.label ?? m.pair}.` }
        }),
    )
    blocks.push({
      key: `${offSide}-off`, title: `${offTeam} offense vs ${defTeam} defense`,
      aName: `${offTeam} offense`, bName: `${defTeam} defense`,
      aColor: offSide === 'away' ? AWAY_COLOR : HOME_COLOR, bColor: offSide === 'away' ? HOME_COLOR : AWAY_COLOR, rows,
    })
  }
  for (const side of ['off', 'def'] as const) {
    const rows = nn(
      metrics.filter(([, m]) => m.side === side && !m.pair).map(([id]) => row(id, find(tend, 'away', side, id, situation), find(tend, 'home', side, id, situation))),
    )
    blocks.push({
      key: `habits-${side}`, title: side === 'off' ? 'Offensive habits' : 'Defensive habits',
      note: 'No direct counterpart on the other side, so the two teams are compared head to head.',
      aName: away, bName: home, aColor: AWAY_COLOR, bColor: HOME_COLOR, rows,
    })
  }
  return blocks.filter((b) => b.rows.length > 0)
}

/** Split a block's rows by unit so each chart shares one sensible scale. */
export function byUnit(rows: TendRow[]): { unit: string; rows: TendRow[]; domain: [number, number] }[] {
  const units = [...new Set(rows.map((r) => r.unit))]
  return units.map((unit) => {
    const rs = rows.filter((r) => r.unit === unit)
    const vals = rs.flatMap((r) => [r.a, r.b, r.league]).filter((v): v is number => v != null)
    const lo = Math.min(...vals)
    const hi = Math.max(...vals)
    const pad = Math.max((hi - lo) * 0.15, unit === 'pct' ? 0.02 : 0.03)
    return { unit, rows: rs, domain: [lo - pad, hi + pad] as [number, number] }
  })
}

// ------------------------------------------------------------------------------------- injuries

export function injuryRank(status: string): number {
  const s = status.toLowerCase()
  if (/\b(out|ir|pup|nfi|susp)/.test(s)) return 0
  if (s.includes('doubtful')) return 1
  if (s.includes('questionable')) return 2
  return 3
}

export const sortInjuries = <T extends { status: string; player: string }>(rows: T[]): T[] =>
  [...rows].sort((a, b) => injuryRank(a.status) - injuryRank(b.status) || a.player.localeCompare(b.player))

// ------------------------------------------------------------------------------------ narrative

/** Words plus arrows (never color alone): sized by |impact|, direction by sign. */
export function impactMarker(impact: number | null | undefined): { arrows: string; words: string } {
  const i = Math.round(impact ?? 0)
  if (i === 0) return { arrows: '●', words: 'neutral' }
  return { arrows: (i > 0 ? '▲' : '▼').repeat(Math.min(Math.abs(i), 2)), words: `${i > 0 ? 'helps' : 'hurts'}${Math.abs(i) >= 2 ? ' a lot' : ''}` }
}

export const trendStatus = (working: boolean | null): string => (working == null ? 'results unclear' : working ? 'producing results' : 'not producing results')

export const sortNotes = <T extends { impact: number }>(notes: T[]): T[] => [...notes].sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))

export const sortMatchupNotes = <T extends { support: number }>(notes: T[]): T[] => [...notes].sort((a, b) => b.support - a.support)

export function sourcesText(n: number): string {
  return `${n} source${n === 1 ? '' : 's'}`
}

/**
 * The market line's time for the page ("Market as of Thu, Nov 5, 8:06 PM ET") and where it came from, for a hover.
 * Null with no line or no source. A schedule line's as_of is the synthetic kickoff - 2h stamp, not when it
 * was seen, so only a snapshot prints a time.
 */
export function marketSource(market: { p_home?: number | null; source?: string | null; as_of?: string | null } | null | undefined): { text: string; source: string } | null {
  if (market?.p_home == null || !market.source) return null
  if (market.source === 'schedules') return { text: 'Market line', source: 'From the nflverse schedule; no time recorded.' }
  const name = market.source === 'odds_api' ? 'The Odds API' : market.source
  return market.as_of ? { text: `Market as of ${kickoffEt(market.as_of)}`, source: `Market line from ${name}.` } : { text: 'Market line', source: `From ${name}.` }
}

/** "Wed, Nov 4" from an ISO date or timestamp. Read as written (UTC) so the day doesn't shift with the viewer's zone. */
export function dayOf(iso: string): string {
  const d = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(iso) || !iso.includes('T') ? iso : `${iso}Z`)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })
}

// ------------------------------------------------------------------------- win probability (M15.3)

/** Plays in the order they happened: the chart's marks and the list under it share this order. */
export const orderedPlays = (ws: WpSeries): WpPlay[] => [...ws.plays].sort((a, b) => a.t - b.t)

const pc = (p: number) => `${Math.round(100 * p)}%`
const score = (r: RetroGame) => `${Math.max(r.result.home_score, r.result.away_score)}–${Math.min(r.result.home_score, r.result.away_score)}`
/** Period from elapsed seconds: Q1 to Q4, then overtime. */
const periodAt = (t: number) => (t >= 3600 ? 'overtime' : `Q${Math.floor(t / 900) + 1}`)

/** The one sentence over the win-probability chart; null when the record has no series. */
export function wpLede(r: RetroGame): string | null {
  const ws = r.wp_series
  if (!ws) return null
  const m = r.result.margin
  if (m === 0) return `Tied ${r.result.home_score}–${r.result.away_score}${ws.ot ? ' after overtime' : ''}.`
  const home = m > 0
  const winner = home ? r.home : r.away
  const low = ws.winner_low ?? [0, Math.min(...ws.points.map(([, p]) => (home ? p : 1 - p)))]
  // a low at t = 0 is where the winner started, so it never "fell" there
  if (ws.winner_low && low[0] > 0 && low[1] < 0.25) {
    const pctText = low[1] < 0.005 ? 'under 1%' : pc(low[1])
    const when = periodAt(low[0])
    return `${winner} won ${score(r)} after its win chance fell to ${pctText} ${when === 'overtime' ? 'in overtime' : `in ${when}`}.`
  }
  return `${winner}'s win chance never fell below ${Math.floor(low[1] * 100 + 1e-9)}% on the way to a ${score(r)} win.`
}

const whereOnField = (yl: number) => (yl === 50 ? 'midfield' : yl < 50 ? `own ${yl}` : `opponent's ${100 - yl}`)
const DRIVE_RESULTS: Record<string, string> = { 'Opp touchdown': 'Touchdown for the defense', 'End of half': 'Ran out of time' }

/** A drive's hover card and row label: when, how it ended, plays and time, where it went. */
export function driveText(d: Drive): DriveTip {
  const secs = Math.max(0, d.t1 - d.t0)
  const time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
  const plays = d.plays == null ? null : `${d.plays} ${d.plays === 1 ? 'play' : 'plays'}`
  const end = d.result === 'Touchdown' ? 'the end zone' : d.end_yl == null ? null : whereOnField(d.end_yl)
  return {
    title: `${d.qtr >= 5 ? 'OT' : `Q${d.qtr}`} · ${d.team}`,
    result: d.result == null ? 'Result not recorded' : (DRIVE_RESULTS[d.result] ?? d.result),
    span: plays ? `${plays}, ${time}` : time,
    detail: d.start_yl == null ? null : end ? `From ${whereOnField(d.start_yl)} to ${end}` : `From ${whereOnField(d.start_yl)}`,
  }
}

/** One sentence over the drives: how often each team scored, the away team first. */
export function driveLede(r: RetroGame): string | null {
  const ds = r.drives
  if (!ds?.length) return null
  const line = (team: string) => {
    const own = ds.filter((d) => d.team === team)
    return { team, scored: own.filter((d) => d.result === 'Touchdown' || d.result === 'Field goal').length, n: own.length }
  }
  const a = line(r.away)
  const h = line(r.home)
  return `${a.team} scored on ${a.scored} of ${a.n} drives, ${h.team} on ${h.scored} of ${h.n}.`
}

const FACTOR_LABELS: Record<string, string> = {
  fumbles: 'Fumble recoveries',
  interceptions: 'Interceptions thrown',
  third_down: '3rd-down conversions',
  fourth_down: '4th-down conversions',
  kicking: 'Field goals and extra points',
  penalties: 'Penalty yards',
  special_teams: 'Return TDs and blocked kicks',
}

/** A luck factor's label from the retro record, with a static fallback. */
export function factorLabel(r: RetroGame, factor: string): string {
  return [...r.teams.home.luck, ...r.teams.away.luck].find((l) => l.factor === factor)?.label ?? FACTOR_LABELS[factor] ?? factor.replace(/_/g, ' ')
}

export type MarkText = { title: string; helped: 'home' | 'away'; team: string; prob: string; swing: string; text: string; counted: string | null }

/**
 * One turning point as strings. The numbers are the team it helped (wpa > 0 helps home): its win
 * probability before and after, and the swing in points. `factor` is the label to print, if any.
 */
export function markText(p: WpPlay, home: string, away: string, factor?: string | null): MarkText {
  const helped = p.wpa > 0 ? 'home' : 'away'
  const view = (x: number) => (helped === 'home' ? x : 1 - x)
  const when = p.qtr >= 5 ? `OT ${p.clock}` : `Q${p.qtr} ${p.clock}`
  return {
    title: p.team ? `${when} · ${p.team}` : when,
    helped,
    team: helped === 'home' ? home : away,
    prob: `${pc(view(p.p_before))} → ${pc(view(p.p_after))}`,
    // from the rounded ends, so the row's own arithmetic holds: 53% → 73% is +20, not +19
    swing: `+${Math.abs(Math.round(100 * view(p.p_after)) - Math.round(100 * view(p.p_before)))} pts`,
    text: p.text.replace(/^\(\d*:\d\d\)\s*/, ''), // the title already has the clock
    counted: factor ? `Counted in: ${factor}` : null,
  }
}

/** The reader's own line on this game (ADR 0034), when they saved one: graded here in the browser, beside the record. */
export type YouPick = { p_home: number; spread_home: number | null } | null | undefined

/** A browser-graded row for the reader's line, in the retro's own terms (pick, right, log loss, spread error). */
export function youRow(r: Pick<RetroGame, 'home' | 'away' | 'result'>, you: NonNullable<YouPick>): GradedPick {
  const m = r.result.margin
  const home = you.p_home >= 0.5
  const y = m > 0 ? 1 : 0
  const p = Math.min(Math.max(you.p_home, 1e-6), 1 - 1e-6)
  return {
    model_id: 'you', label: SHORT.you, kind: 'approach', status: 'unofficial', p_home: you.p_home,
    pick: home ? r.home : r.away, p_pick: home ? you.p_home : 1 - you.p_home,
    right: m === 0 || you.p_home === 0.5 ? null : home === m > 0,
    log_loss: m === 0 ? NaN : -(y * Math.log(p) + (1 - y) * Math.log(1 - p)),
    spread_home: you.spread_home, spread_error: you.spread_home == null ? null : Math.abs(you.spread_home - m), best: false,
  }
}

// -------------------------------------------------------------------------------------- news

/** The first n sentences of a text. */
export const firstSentences = (t: string, n: number) => (t.match(new RegExp(`^(?:.*?[.!?](?:\\s|$)){1,${n}}`))?.[0] ?? t).trim()

const lastName = (name: string) => name.replace(/\s+(Jr\.?|Sr\.?|II|III|IV)$/, '').split(/\s+/).pop() ?? name

/** The research's injury note on a player still in doubt (questionable, doubtful, hurt in practice): the
 * context a designation alone doesn't give. Its first sentence, or null. */
export function doubtNote(t: Narrative['home'] | null | undefined, s: HealthStarter): string | null {
  if (!t || s.p_play === 0 || s.reserve) return null
  const who = lastName(s.player)
  const n = t.notes.find((x) => x.kind === 'injury' && new RegExp(`\\b${who.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(x.text))
  return n ? firstSentences(n.text, 1) : null
}

