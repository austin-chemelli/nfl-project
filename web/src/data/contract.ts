/**
 * The site JSON contract (mirrors src/nfl/site.py, schema v2). zod schemas validate every file at
 * load time so a Python-side contract change fails loudly (in tests and in dev) instead of rendering
 * blanks. Objects are "loose": extra fields are allowed, missing required ones are errors.
 */
import { z } from 'zod'

// zod's JIT probes `new Function`, which the site's CSP (no unsafe-eval) reports on every load.
z.config({ jitless: true })

const num = z.number()
const nnum = z.number().nullable()
const nstr = z.string().nullable()

// ---------------------------------------------------------------------------------------- meta

export const ModelInfo = z.looseObject({
  label: z.string(),
  kind: z.string(), // approach | reference | ensemble | global (the ensemble never reaches a page)
  approach: z.string().optional(),
})

export const Member = z.looseObject({
  feature: z.string(),
  sign: num,
  adv: z.boolean(),
  label: z.string(),
  unit: z.string(),
  description: z.string(),
})

export const Group = z.looseObject({
  id: z.string(),
  name: z.string(),
  heading: z.string(),
  meaning: z.string(),
  description: z.string(),
  game_level: z.boolean(),
  context_only: z.boolean().default(false), // shown as context, carries no weight in a public line
  members: z.array(Member),
})

export const Approach = z.looseObject({
  id: z.string(),
  name: z.string(),
  blurb: z.string(),
  emphasis: z.array(z.string()),
  public_line: z.string(),
  home_field_why: z.string(),
  why: z.record(z.string(), z.string()),
  persona_share: z.record(z.string(), num),
  public_share: z.record(z.string(), num),
  history_share: z.record(z.string(), num),
  history_shifted_points: nnum,
  calibration_scale: nnum,
  trained_through: num,
})

export const TendencyMetric = z.looseObject({
  side: z.enum(['off', 'def']),
  label: z.string(),
  unit: z.string(),
  pair: nstr,
  help: z.string(),
})

// ------------------------------------------------------- your own approach (ADR 0034, M30)
// Inputs for a reader's custom line, scored in the browser (src/nfl/site.py, "your own approach").

/** One game's group composites as of the headline row's lock (or the graded lock, in custom_<season>.json). */
export const Composites = z.looseObject({
  as_of: nstr,
  neutral: z.boolean(),
  c: z.record(z.string(), num),
  // the news adjustment every line took at that lock, in points (ADR 0032); older files lack it
  news_pts: num.default(0),
})

/** meta.custom: what a saved custom line is tied to; older meta files lack it (no "You" anywhere). */
export const CustomMeta = z.looseObject({
  registry_version: z.string(),
  key: z.string(),
  trained_through: num,
  groups: z.array(z.string()),
  live_only: z.array(z.string()),
  market_cap: num,
})

export const CustomGame = Composites.extend({
  game_id: z.string(),
  week: num,
  home: z.string(),
  away: z.string(),
  kickoff_utc: nstr,
  home_won: num,
  status: z.enum(['locked', 'backfill']),
  p_student: nnum,
  p_market: nnum,
})

/** site/custom_<season>.json: every graded game with the composites at the Student's graded lock. */
export const CustomSeason = z.looseObject({
  schema_version: z.string(),
  season: num,
  key: z.string(),
  groups: z.array(z.string()),
  games: z.array(CustomGame),
})

export const Meta = z.looseObject({
  schema_version: z.string(),
  generated_at: z.string(),
  season: num,
  current_week: num,
  weeks: z.array(num),
  freshness: z.record(z.string(), z.string()),
  models: z.record(z.string(), ModelInfo),
  approaches: z.array(Approach),
  groups: z.looseObject({
    registry_version: z.string(),
    headings: z.array(z.string()),
    units: z.record(z.string(), z.string()),
    groups: z.array(Group),
  }),
  // added in site.py after the first publish; older meta.json files lack them (labels fall back to ids)
  tendency_metrics: z.record(z.string(), TendencyMetric).default({}),
  tendency_situations: z.record(z.string(), z.string()).default({}),
  // the league's spread per team-level feature (Details tab); older files lack it and the rows go plain
  feature_bands: z.record(z.string(), z.looseObject({ lo: num, q1: num, med: num, q3: num, hi: num })).default({}),
  last_lock: z.looseObject({ lock_ts: z.string(), season: num, week: num, slot: nstr }).nullable(),
  // the situation registry (ADR 0028): labels and one-sentence definitions; older files lack it
  split_defs: z.record(z.string(), z.looseObject({ label: z.string(), definition: z.string(), chooser: z.enum(['offense', 'defense', 'neither']), no_edge: z.string().default('') })).default({}),
  custom: CustomMeta.nullable().default(null),
  // M38: the news adjustment's live record, for the game's news line; older files lack it
  news_record: z.looseObject({ games: num, moved: num, better: num.optional(), worse: num.optional() }).nullable().default(null),
})

// --------------------------------------------------------------------------------------- slate

export const ModelPick = z.looseObject({
  p_home: num,
  spread_home: nnum,
  status: z.enum(['locked', 'backfill', 'preview', 'pregame']),
  lock_ts: nstr,
  divergence: nnum,
})

export const MarketLine = z.looseObject({
  p_home: nnum,
  spread_home: nnum,
  total: nnum,
  as_of: nstr,
  source: nstr,
})

const qbSides = z.looseObject({ home: nstr.default(null), away: nstr.default(null) }).default({ home: null, away: null })

/** What a slate card needs beyond the row (U4). Absent from files built before it, so the whole block is optional. */
export const CardData = z.looseObject({
  edges: z.record(z.string(), z.looseObject({ favors: nstr, strength_pct: nnum })).default({}),
  injuries: z
    .array(z.looseObject({ team: z.string(), player: z.string(), pos: nstr, status: z.string(), starter: z.boolean().default(false), new: z.boolean().default(false) }))
    .default([]),
  usual_qb: qbSides,
  last_qb: qbSides,
  charted_qb: qbSides,
  weather_concern: nnum.default(null),
  contrast: z
    .looseObject({ offense: z.string(), defense: z.string(), off_label: z.string(), def_label: z.string(), off_rank: num, def_rank: num })
    .nullable()
    .default(null),
})

// The market line's path before kickoff (ADR 0024). Spread + = home favored; a move > 0 is toward home.
const LineWindow = z.looseObject({ spread_home: nnum.default(null), total: nnum.default(null), p_home: nnum.default(null), hours: nnum.default(null) })
export const LineMove = z.looseObject({
  first_seen: z.string(), // our first snapshot of the game, not the opener
  latest: z.string(),
  n_points: num,
  lock_ts: nstr.default(null),
  since_first: LineWindow.nullable().default(null),
  since_lock: LineWindow.nullable().default(null),
  last_day: LineWindow.nullable().default(null),
})
export const LinePoint = z.looseObject({ ts: z.string(), spread_home: nnum.default(null), total: nnum.default(null), p_home: nnum.default(null), n_books: num })
export const MarketEvent = z.looseObject({
  ts: z.string(),
  kind: z.string(), // qb, injury, coaching, lock
  team: nstr.default(null),
  text: z.string(),
  source_url: nstr.default(null),
  after: num, // index of the last line point before it: the event sits in the move from `after` to `after + 1`
  // injury events: the change itself, so one report's changes fold into one row (older files lack them)
  player: nstr.optional(), pos: nstr.optional(), status: nstr.optional(), was: nstr.optional(),
})
// Each sportsbook's line at the latest snapshot before kickoff, and where they disagree (ADR 0024, M20.13).
export const BookLine = z.looseObject({
  book: z.string(), // the Odds API key: draftkings, fanduel, ...
  spread_home: nnum.default(null), // + = home favored
  home_price: nnum.default(null),
  away_price: nnum.default(null),
  total: nnum.default(null),
  over_price: nnum.default(null),
  under_price: nnum.default(null),
  p_home: nnum.default(null), // the moneyline without the vig
})
const BookRange = z.looseObject({ lo: num, hi: num, median: num, gap: num })
export const Books = z.looseObject({
  snapshot_ts: z.string(),
  books: z.array(BookLine),
  spread: BookRange.nullable().default(null),
  total: BookRange.nullable().default(null),
  key: nnum.default(null), // the key spread (0, ±3, ±7) the books straddle
  flags: z.array(z.string()).default([]), // spread_gap, spread_key, total_gap
  n_stale: num.default(0),
})
// What could swing a game, and the quarterback what-if (ADR 0024): the model's sensitivity, not the market's.
const QbScenario = z.looseObject({ qb: nstr.default(null), name: nstr.default(null), status: nstr.default(null), p_home: z.record(z.string(), nnum) })
export const Swing = z.looseObject({
  kind: z.string(), // qb, injury, coaching, rest, weather
  team: nstr.default(null),
  text: nstr.default(null),
  why: nstr.default(null), // qb only: status, chart, usual
  assumed: QbScenario.nullable().default(null),
  alternative: QbScenario.nullable().default(null),
})
// One approach 10+ points of win chance from the market at lock (ADR 0024), graded after the game.
// Player impact claims (ADR 0027, M24.4): context, never a model input. Mirrors nfl.players.claims.
export const KeyPlayer = z.looseObject({
  player: z.string(),
  pos: nstr, // the injury report's position
  grp: z.string(), // the value model's group (QB, RB, WR, TE, OL, EDGE, CB, S)
  status: z.string(), // Out, Doubtful or Questionable
  p_play: nnum, // how often players listed so have played (2016+); 0 for Out
  p_play_n: num,
  value_pts: num, // what he's worth to his team in points of spread
  at_risk: nnum, // value x (1 - p_play)
  sentence: z.string(),
})
export const KeyPlayers = z.looseObject({ home: z.array(KeyPlayer), away: z.array(KeyPlayer) })
export type KeyPlayer = z.infer<typeof KeyPlayer>
// The formation map (ADR 0027, M24.5): each side's eleven starters on offense and defense from the
// latest depth chart before the site build; value null for a player without enough recent games
// (every group is valued since M24.7); status only for a player on this week's report.
export const LineupSpot = z.looseObject({
  slot: z.string(), // LT, LG, C, RG, RT, TE, WR1-3, QB, RB; LDE, LDT, NT, RDT, RDE, SLB, LILB, MLB, RILB, WLB, LCB, RCB, SS, FS
  player: z.string(),
  grp: nstr,
  value_pts: nnum,
  status: nstr,
  p_play: nnum,
  at_risk: nnum,
  steps_in: nstr.optional(), // Out or Doubtful: the first man behind him the report doesn't rule out (absent otherwise, and in older files)
})
export const SideLineup = z.looseObject({
  chart_ts: z.string(),
  reported: z.boolean().default(false), // any game status on the week's report yet; before it, a full ring is no report, not healthy
  offense: z.array(LineupSpot),
  defense: z.array(LineupSpot),
  off_chart: z.array(LineupSpot).default([]), // regular starters on the report the chart has moved down (slot = his group)
  offense_formation: nstr.default(null),
  defense_formation: nstr.default(null),
})
export const Lineups = z.looseObject({ home: SideLineup.nullable().default(null), away: SideLineup.nullable().default(null) })
export type LineupSpot = z.infer<typeof LineupSpot>
export type SideLineup = z.infer<typeof SideLineup>
export const PlayerClaimGrade = z.looseObject({
  game_id: z.string(), season: num, week: num, team: z.string(), opponent: z.string(),
  player: z.string(), pos: nstr, grp: z.string(), status_before: z.string(), p_play: nnum,
  value_pts: num, expected: num, moved: num, hours: nnum, out_seen: z.string(),
  margin_vs_line: nnum, // the team's margin minus its line before the change; null until played
})
export const TeamAvailability = z.looseObject({
  week: num,
  players: z.array(z.looseObject({ player: z.string(), grp: z.string(), value_pts: num, status: nstr, p_play: nnum, at_risk: nnum })),
  listed: z.array(KeyPlayer),
  reported: z.boolean(), // false before any pass has read this week's report
  value_at_risk: nnum, // null when not reported: no report yet is not "nobody hurt"
})

// How far from full strength (M24.7): the full-strength starters, what each is expected to miss
export const HealthStarter = z.looseObject({
  gsis_id: nstr.optional(),
  slot: z.string(), unit: z.string(), player: z.string(), grp: nstr, value_pts: nnum,
  status: nstr, reserve: z.boolean().default(false), p_play: num, since_week: nnum.default(null),
  eligible_week: nnum.default(null), replaced_by: nstr.default(null), missing_pts: nnum,
  doubt: z.boolean().default(false), // missed or limited in practice before Friday's game statuses: shown, not counted
  depth: z.array(z.looseObject({ player: z.string(), value_pts: nnum, status: nstr })).default([]), // the chart behind him at the spot
  steps_in: nstr.optional(), // who plays if he can't: the first man behind him the report doesn't rule out (absent in older files)
  key: z.boolean().default(false), // a key player (round 3): top of his position league-wide, or a contract or draft star
  weight: num.default(0), // his spot's weight: the position's scale, 1.5x for a key player; health is in these, not points
})
const counts = { out: num.default(0), key_out: num.default(0) } // starters not expected to play fully, and how many are key
export const HealthGroup = z.looseObject({ grp: z.string(), full_pts: num, missing_pts: num, doubt_pts: num.default(0), health: nnum, starters: num.default(0), ...counts })
export const HealthWeek = z.looseObject({ week: num, health: nnum, missing_pts: num, full_pts: num.optional(), ...counts })
// a position room graded against the league (M24.7 round 3, PR B): rank 1-32 at full strength and
// estimated now with the room's injuries
export const RoomGrade = z.looseObject({
  grp: z.string(), rank: num, label: z.string(), z: num, basis: z.string().default('team'),
  games: nnum.default(null), plays: nnum.default(null),
  stats: z.array(z.looseObject({ key: z.string(), label: z.string(), value: num, rank: num })).default([]),
  health: nnum.default(null), now_rank: num, now_label: z.string(),
})
export type RoomGrade = z.infer<typeof RoomGrade>
export const TeamHealth = z.looseObject({
  now: z.looseObject({ week: num, reported: z.boolean().default(false), health: nnum, missing_pts: num, doubt_pts: num.default(0), full_pts: num, ...counts, groups: z.array(HealthGroup), starters: z.array(HealthStarter) }),
  by_week: z.array(HealthWeek).default([]),
  outlook: z.array(HealthWeek).default([]),
  rooms: z.array(RoomGrade).default([]),
})
const GameHealthSide = z.looseObject({ health: nnum, missing_pts: num, full_pts: num, ...counts, reported: z.boolean().default(false), starters: z.array(HealthStarter).default([]) })
// The Health tab's board (Austin 2026-11-15, nfl/players/mismatch.py): each offense's rooms against the defense's that face them
const BoardRoom = z.looseObject({
  team: z.string(), grp: z.string(), name: z.string(), rank: num, label: z.string(), now_rank: num, now_label: z.string(), health: nnum.default(null),
  missing: z.array(z.looseObject({ player: z.string(), status: nstr, out: z.boolean(), key: z.boolean().default(false) })).default([]), // who isn't expected to play fully
})
export const BoardRow = z.looseObject({
  offense: BoardRoom, defense: BoardRoom,
  favours: nstr, // the team whose room ranks 6+ places better now; null reads even
  moved: z.boolean(), // the injuries moved the gap by 8+ ranks
  flag: z.boolean(), // 12+ ranks apart now, or moved
  sentence: nstr, // a template line for a flagged pair
})
export type BoardRow = z.infer<typeof BoardRow>
export const HealthBoard = z.looseObject({
  sides: z.array(z.looseObject({ offense: z.string(), defense: z.string(), rows: z.array(BoardRow) })),
  lede: nstr, notes: z.array(z.string()).default([]),
  lede_kind: z.enum(['moved', 'gap']).nullable().default(null), // the lede is the pair injuries moved most, or the widest gap
})
export type HealthBoard = z.infer<typeof HealthBoard>
export const GameHealth = z.looseObject({
  home: GameHealthSide.nullable().default(null), away: GameHealthSide.nullable().default(null),
  board: HealthBoard.nullable().optional(), // absent in older files
})
export type HealthStarter = z.infer<typeof HealthStarter>
export type TeamHealth = z.infer<typeof TeamHealth>

export const StrongCall = z.looseObject({
  game_id: z.string(), week: num, model_id: z.string(), lock_ts: nstr.default(null), side: z.string(), team: z.string(),
  p_home: num, market_p: num, spread_home: nnum.default(null), market_spread: nnum.default(null),
  top_groups: z.array(z.looseObject({ group: z.string(), name: z.string(), logit: num })).default([]),
  assumption: z.looseObject({ team: nstr.default(null), assumed: nstr.default(null), alternative: nstr.default(null) }).nullable().default(null),
  what_if_p_home: nnum.default(null), sentence: z.string(),
  result: nstr.default(null), log_loss: nnum.default(null), market_log_loss: nnum.default(null), closing_toward: z.boolean().nullable().default(null),
})
export const ExpectedScore = z.looseObject({ total: num, sd: nnum.default(null), market_total: nnum.default(null), lock_ts: nstr.default(null), home: nnum.default(null), away: nnum.default(null) })
export type ExpectedScore = z.infer<typeof ExpectedScore>
export const Today = z.looseObject({ scored_at: z.string(), models: z.record(z.string(), z.looseObject({ p_home: nnum, spread_home: nnum.default(null) })) })
export type Swing = z.infer<typeof Swing>
export type StrongCall = z.infer<typeof StrongCall>
export type LineMove = z.infer<typeof LineMove>
export type LinePoint = z.infer<typeof LinePoint>
export type Books = z.infer<typeof Books>
export type BookLine = z.infer<typeof BookLine>
export type MarketEvent = z.infer<typeof MarketEvent>

export const GameRow = z.looseObject({
  game_id: z.string(),
  season: num,
  week: num,
  kickoff_utc: z.string(),
  away: z.string(),
  home: z.string(),
  stadium: nstr,
  roof: nstr,
  neutral_site: z.boolean(),
  away_qb: nstr,
  home_qb: nstr,
  result: z.looseObject({ home_score: nnum, away_score: nnum, margin: num }).nullable(),
  market: MarketLine.nullable(),
  models: z.record(z.string(), ModelPick),
  // a bad card costs that game its why line, not the week its slate; contract.test.ts checks them
  card: CardData.nullable().default(null).catch((ctx) => {
    console.warn('slate card dropped', ctx.error.issues.slice(0, 3))
    return null
  }),
  line_move: LineMove.nullable().default(null),
  // ADR 0034: the inputs a saved custom line reads; older files lack it (no "You" on that game)
  composites: Composites.nullable().default(null),
})

// The slate's whats_new (M38): the week's biggest research items across games; no longer shown (2026-12-19), kept for open tabs
export const LeagueNew = z.looseObject({ game_id: z.string(), team: z.string(), kind: z.string(), text: z.string(), impact: num, source_url: z.string() })
export type LeagueNew = z.infer<typeof LeagueNew>
export const Slate = z.looseObject({
  schema_version: z.string(),
  season: num,
  week: num,
  generated_at: z.string(),
  games: z.array(GameRow),
  whats_new: z.array(LeagueNew).default([]),
})

// ---------------------------------------------------------------------------------------- game

export const Contribution = z.looseObject({
  p_home: num,
  home_field_pp: nnum,
  news_pp: nnum.optional(), // the news adjustment's own piece (ADR 0032); absent on older files
  groups: z.record(z.string(), z.looseObject({ pp: nnum, features: z.record(z.string(), nnum) })),
})

export const Tendency = z.looseObject({
  team_side: z.enum(['home', 'away']),
  side: z.enum(['off', 'def']),
  situation: z.string(),
  metric: z.string(),
  rate: nnum,
  raw_rate: nnum,
  n: num,
  league_rate: nnum,
})

export const Injury = z.looseObject({
  week: num,
  team: z.string(),
  player: z.string(),
  pos: nstr,
  status: z.string(),
  practice: nstr,
  injury: nstr,
  gsis_id: nstr.optional(), // matches a full-strength starter (the Health tab marks key players)
})

const Url = z.string()
export const Note = z.looseObject({ text: z.string(), kind: z.string(), impact: num, source_url: Url.nullable() })
export const SchemeTrend = z.looseObject({
  unit: z.enum(['offense', 'defense']),
  trend: z.string(),
  working: z.boolean().nullable(),
  sources: z.array(Url),
})
export const TeamNarrative = z.looseObject({
  team: z.string(),
  qb_status: num,
  qb_unconfirmed: z.boolean().optional(), // v4: the research couldn't confirm the starter; counted as 0
  qb_name: nstr,
  injury_impact: num,
  key_absences: z.array(z.string()),
  sentiment: num,
  hype: num,
  coaching_turmoil: num,
  motivation: num,
  revenge: z.boolean(),
  lookahead: z.boolean(),
  summary: z.string(),
  notes: z.array(Note).default([]),
  scheme_trends: z.array(SchemeTrend).default([]),
})
// v4 (M38): the few things new this week, most important first; `why` only when not obvious
export const NewItem = z.looseObject({
  team: nstr,
  kind: z.string(),
  text: z.string(),
  why: nstr.optional(),
  impact: num,
  source_url: Url,
})
export type NewItem = z.infer<typeof NewItem>
export const Narrative = z.looseObject({
  schema_version: z.string(),
  game_id: z.string(),
  known_as_of: z.string(),
  producer: z.string(),
  model: z.string(),
  home: TeamNarrative,
  away: TeamNarrative,
  public_pick: nstr.optional(),
  public_bet_pct_home: nnum.optional(),
  upset_buzz: num,
  weather_concern: num,
  consensus_narrative: z.string(),
  whats_new: z.array(NewItem).optional(), // absent before schema v4: the page falls back to notes
  matchup_notes: z.array(z.looseObject({ text: z.string(), support: num, sources: z.array(Url) })).default([]),
  claims: z.array(
    z.looseObject({
      claim: z.string(),
      category: z.string(),
      team: nstr.optional(),
      source_url: Url,
      source_title: nstr.optional(),
      published_at: nstr.optional(),
      confidence: z.string(),
    }),
  ),
})

// Matchups and paths to an upset (ADR 0028, M25.3). Mirrors site.py's game_matchups / game_paths; both
// are null when there is nothing to show (before Week 3, no split model, no line).
export const MatchupRow = z.looseObject({
  split: z.string(),
  label: z.string(),
  chooser: z.enum(['offense', 'defense', 'neither']),
  has_edge: z.boolean(),
  opp_rate: nnum, // how often the choosing unit puts the game in the situation
  opp_rate_lo: nnum, // the league's spread of that habit across teams
  opp_rate_q1: nnum,
  opp_rate_med: nnum,
  opp_rate_q3: nnum,
  opp_rate_hi: nnum,
  rate_faced: nnum, // the other unit's own rate so far
  n_with: num,
  n_without: num,
  epa_with: nnum,
  epa_without: nnum,
  shrunk_gap: nnum,
  league_gap: nnum,
  edge_pts_pg: nnum, // > 0 favours the offense of the side
  favours: z.enum(['offense', 'defense']).nullable(),
  reliability: z.enum(['stable', 'some', 'noise']),
  note: z.string(),
})
export type MatchupRow = z.infer<typeof MatchupRow>

// The face-off (redesign, 2026-11-12): the offense's rank against the defense's on each stat, 1 = best.
export const FaceOffRow = z.looseObject({
  id: z.string(),
  label: z.string(),
  off_noun: z.string(),
  def_noun: z.string(),
  off_rank: num,
  def_rank: num,
  n_teams: num,
  edge: z.enum(['offense', 'defense', 'even']),
})
export type FaceOffRow = z.infer<typeof FaceOffRow>

export const Matchups = z.looseObject({
  as_of_week: num,
  sides: z.array(
    z.looseObject({
      offense: z.string(),
      defense: z.string(),
      rows: z.array(MatchupRow),
      face_off: z.array(FaceOffRow).default([]),
      // M36: template sentences when a unit's schedule was among the five toughest or easiest
      schedule: z.array(z.string()).default([]),
    }),
  ),
  lede: nstr,
})
export type Matchups = z.infer<typeof Matchups>

export const PathCondition = z.looseObject({
  id: z.string(),
  label: z.string(),
  definition: z.string(),
  win_rate_if: nnum,
  win_rate_pct: nnum,
  n: num,
  happens: nnum,
  happens_pct: nnum,
  base_rate: nnum,
  base_rate_pct: nnum,
  dog_games: num,
  dog_count: num,
  fav_games: num,
  fav_count: num,
  plausibility: z.string(),
  measured_r: nnum,
  help: z.string(),
})

// A lever: the dog's strong unit against the favorite's weak one (redesign, 2026-11-12).
export const PathLever = z.looseObject({
  id: z.string(),
  label: z.string(),
  side: z.enum(['offense', 'defense', 'net']),
  dog_noun: z.string(),
  fav_noun: z.string(),
  dog_rank: num,
  fav_rank: num,
  n_teams: num,
  gap: num,
  win_rate_pct: nnum,
  base_rate_pct: nnum,
  plausibility: z.string(),
  tier: num,
  headline: z.string(),
})
export type PathLever = z.infer<typeof PathLever>

export const PathChip = z.looseObject({
  id: z.string(),
  label: z.string(),
  kind: z.enum(['even', 'favorite', 'weak']),
  dog_noun: z.string(),
  fav_noun: z.string(),
  dog_rank: num,
  fav_rank: num,
  text: z.string(),
})
export type PathChip = z.infer<typeof PathChip>

export const UpsetPaths = z.looseObject({
  game_id: nstr,
  season: num,
  week: num,
  as_of_week: num,
  dog: z.string(),
  favorite: z.string(),
  size: num,
  bucket: z.string(),
  base_rate: nnum,
  base_rate_pct: nnum,
  conditions: z.array(PathCondition),
  top: z.array(z.string()),
  sentence: z.string(),
  levers: z.array(PathLever).default([]),
  chips: z.array(PathChip).default([]),
})
export type UpsetPaths = z.infer<typeof UpsetPaths>

// Both teams' edge cards (game-preview-hub, 2026-11-12): the underdog first, each against its role's history.
export const EdgeSide = z.looseObject({
  team: z.string(),
  opponent: z.string(),
  role: z.enum(['underdog', 'favorite', 'pick']),
  size: num,
  bucket: z.string(),
  base_rate_pct: nnum,
  levers: z.array(PathLever).default([]),
  chips: z.array(PathChip).default([]),
  met: z.array(z.string()).nullable().default(null), // after the game: the levers the team won
})
export type EdgeSide = z.infer<typeof EdgeSide>

export const PathsOutcome = z.looseObject({
  game_id: z.string(),
  dog: z.string(),
  favorite: z.string(),
  size: num,
  bucket: z.string(),
  dog_won: z.boolean(),
  tied: z.boolean(),
  margin: num,
  conditions: z.array(z.looseObject({ id: z.string(), label: z.string(), met: z.boolean() })),
  met: z.array(z.string()),
  sentence: z.string(),
})
export type PathsOutcome = z.infer<typeof PathsOutcome>

// Market leans from the ledger (ADR 0028, M25.6): points toward the home team, with a CI and its parts.
export const Lean = z.looseObject({
  game_id: nstr,
  season: num,
  week: num,
  home: z.string(),
  away: z.string(),
  pts: num,
  lo: num,
  hi: num,
  side: z.string(),
  parts: z.array(z.looseObject({ candidate: z.string(), label: z.string(), pts: num, lo: num, hi: num })),
  tracked: z.boolean(),
  grade: z.enum(['right', 'wrong', 'push']).nullable(),
})
export type Lean = z.infer<typeof Lean>
export const LeansRecord = z.looseObject({
  from_season: num,
  from_week: num,
  weeks_tracked: num,
  n: num,
  right: num,
  wrong: num,
  push: num,
  mean_abs_pts: num,
})
export type LeansRecord = z.infer<typeof LeansRecord>

/** What the week's news added to the Student's line (ADR 0032): points, home-minus-away; null without research. */
export const GameNews = z.looseObject({
  pts: nnum,
  football_only_spread: nnum, // the Student's spread before the news (home favored > 0)
  reasons: z.array(z.looseObject({ label: z.string(), team: z.string(), pts: num })),
  reasons_source: z.string().optional(), // 'recomputed' = today's weights on the stored features
  cap_pts: num,
})
export type GameNews = z.infer<typeof GameNews>

/** Season-to-date leaders (ADR 0036): per category, the team's top players. */
export const Leader = z.looseObject({
  player_id: z.string(),
  name: z.string(),
  pos: z.string(),
  games: num,
  stats: z.record(z.string(), num),
  per_game: num,
})
export const TeamLeaders = z.record(z.string(), z.array(Leader)) // passing, rushing, receiving, sacks, interceptions, tackles

/** M32 player analysis (src/nfl/players/vs_defense.py, backups.py, analysis.py). Context only. */
export const PlayerClaim = z.looseObject({
  kind: z.string(), // qb, rb, te, edge
  direction: z.enum(['up', 'down']), // up: a big game likelier; down: a hard game likelier
  gsis_id: z.string(),
  name: z.string(),
  team: z.string(),
  opp: z.string(),
  games: num,
  usual: num, // his mean over this season's earlier games
  allowed: num, // the opposing unit's mean over its earlier games of what it gives up over usual
  rank: num, // 1 = gives up the most
  units: num,
  rank_words: z.string(),
  rate: num, // big (or hard) games in this rank band, 2016-2025
  rate_usual: num, // the same across all games
  history_n: num,
  badge: z.string(), // stable, some
  split_half_r: nnum.default(null),
  sentence: z.string(),
  history: z.string(),
})
export const BackupMeasure = z.looseObject({
  label: z.string(), unit: z.string(),
  sub_rate: nnum.default(null), sub_n: num, sub_est: nnum.default(null), small: z.boolean(),
  starter_rate: nnum.default(null), starter_n: num, starter_est: nnum.default(null),
  prior_band: z.string(), prior_rate: nnum.default(null), prior_players: num, league: nnum.default(null),
})
export const Backup = z.looseObject({
  slot: z.string(),
  grp: z.string().nullable().default(null),
  key: z.boolean().default(false),
  starter: z.looseObject({ name: z.string(), gsis_id: z.string(), status: z.string().nullable().default(null) }),
  sub: z.looseObject({ name: z.string(), gsis_id: z.string().nullable().default(null), starts_now: num.default(0), starts: num.default(0), draft: z.string().default('') }),
  measure: BackupMeasure.nullable().default(null),
  verdict: z.string().nullable().default(null), // a big drop, some drop, about the same; null without a measure
  room: z.looseObject({ rank: num, now_rank: num }).optional(),
  sentence: z.string(),
})
export const PlayerAnalysisSide = z.looseObject({
  claims: z.array(PlayerClaim).default([]),
  checked: z.array(z.looseObject({ name: z.string(), kind: z.string() })).default([]),
  backups: z.array(Backup).default([]),
})
/** M32.7 how they'll attack (src/nfl/players/styles.py): a defense's habits and receivers' styles. Style, not a forecast. */
export const AttackLine = z.looseObject({
  habit: z.string(), value: num, league: num, rank: num, units: num,
  direction: z.enum(['most', 'least']), badge: z.string(), repeat_r: num,
  player: nstr.default(null), gsis_id: nstr.default(null), sentence: z.string(),
})
export const AttackReceiver = z.looseObject({
  gsis_id: z.string(), name: z.string(), grp: z.string(), games: num, targets_pg: num, team_share: num,
  areas: z.record(z.string(), num), adot: nnum.default(null), yac: nnum.default(null),
})
export const AttackSide = z.looseObject({ offense: z.string(), defense: z.string(), lines: z.array(AttackLine).default([]), receivers: z.array(AttackReceiver).default([]) })
export const Attack = z.looseObject({ home: AttackSide, away: AttackSide })
export type AttackLine = z.infer<typeof AttackLine>
export type AttackReceiver = z.infer<typeof AttackReceiver>
export type AttackSide = z.infer<typeof AttackSide>
export const PlayerAnalysis = z.looseObject({ home: PlayerAnalysisSide, away: PlayerAnalysisSide, attack: Attack.nullable().default(null) })
export const PlayerForm = z.looseObject({
  kind: z.string(), gsis_id: z.string(), name: z.string(), games: num, unit: z.string(), usual: num,
  last3: nnum.default(null), before: nnum.default(null), lately: nnum.default(null),
})
export const TeamAnalysis = z.looseObject({
  week: num,
  opponent: z.string(),
  form: z.array(PlayerForm).default([]),
  claims: z.array(PlayerClaim).default([]),
  backups: z.array(Backup).default([]),
  attack: z.looseObject({ offense: AttackSide, defense: AttackSide }).nullable().default(null), // M32.7
})
export type PlayerClaim = z.infer<typeof PlayerClaim>
export type Backup = z.infer<typeof Backup>
export type PlayerAnalysis = z.infer<typeof PlayerAnalysis>
export type PlayerAnalysisSide = z.infer<typeof PlayerAnalysisSide>
export type PlayerForm = z.infer<typeof PlayerForm>
export type TeamAnalysis = z.infer<typeof TeamAnalysis>
// ----------------------------------------------------------------------------- recent form (M34)
// Mirrors src/nfl/trends.py: what changed lately and since when, with the history label. Context only.
// One loose shape for every kind (qb, qb_back, record, shift); `form` on a game or team file falls back
// to null if a story doesn't parse, so a later change costs the card, never the page.

const FormSide = z.looseObject({
  games: num, record: nstr.default(null), passing: nnum.default(null), offense: nnum.default(null), deserved: nnum.default(null),
})
export const FormBand = z.looseObject({ lo: nnum, hi: nnum, mid: nnum })
export const FormStory = z.looseObject({
  kind: z.string(), // qb | qb_back | record | shift
  since_week: num,
  direction: z.string(), // better | worse (for the team)
  sentence: z.string(),
  sub: nstr.default(null),
  watch: nstr.default(null), // "Watch for ..." when a player is due back
  label_text: nstr.default(null), // what history says about stories like this one
  preview: z.boolean(), // shown on the game's Preview; the rest only on the team page
  cause: nstr.default(null), // 'qb' when a quarterback change lines up with it
  // shift
  phase: z.string().optional(), label: z.string().optional(), unit: z.string().optional(),
  before: nnum.optional(), since: nnum.optional(), season: nnum.optional(), band: FormBand.optional(),
  higher_better: z.boolean().optional(), games_before: num.optional(), games_since: num.optional(),
  // record
  record: z.string().optional(), record_before: z.string().optional(), record_since: z.string().optional(),
  margin_kind: z.string().optional(), margin_before: nnum.optional(), margin_since: nnum.optional(),
  // qb, qb_back
  usual: z.string().optional(), with: FormSide.optional(), without: FormSide.optional(),
  back_this_week: z.boolean().optional(), status: nstr.optional(), now_on: nstr.optional(),
})
export type FormStory = z.infer<typeof FormStory>
export const TeamForm = z.looseObject({ team: z.string(), as_of_week: num, games: num, stories: z.array(FormStory) })
export type TeamForm = z.infer<typeof TeamForm>
export const GameForm = z.looseObject({ as_of_week: num, home: z.array(FormStory), away: z.array(FormStory) })
export type GameForm = z.infer<typeof GameForm>
/** `site/trends.json`: every team going into the coming week, plus the history behind the labels. */
export const TrendsFile = z.looseObject({
  season: num,
  as_of_week: num,
  history: z.looseObject({}),
  teams: z.record(z.string(), TeamForm),
})
export type TrendsFile = z.infer<typeof TrendsFile>

// ------------------------------------------------------------------------- last four games (M39)
// Mirrors src/nfl/last_games.py: each team's finished games this season that kicked off before this
// one, most recent first, at most four. Plain scores; display only.

export const PastResult = z.looseObject({
  game_id: z.string(),
  week: z.number(),
  game_type: z.string().default('REG'),
  opp: z.string(),
  site: z.enum(['home', 'away', 'neutral']),
  pts: z.number(),
  opp_pts: z.number(),
  result: z.enum(['W', 'L', 'T']),
})
export type PastResult = z.infer<typeof PastResult>

export const LastGames = z.looseObject({
  home: z.array(PastResult).default([]),
  away: z.array(PastResult).default([]),
})

// ------------------------------------------------------------------------------ stat splits (M37)
// Mirrors src/nfl/stat_splits.py: a season number beside the same number over a smaller sample, only
// where they clearly differ. qb and last4 sit under a tale-of-the-tape feature; usage under a player.
export const StatSplit = z.looseObject({
  kind: z.string(), // qb | last4 | usage
  team: z.string(),
  feature: z.string().optional(), // qb, last4: the tape feature it sits under
  phase: z.string().optional(),
  player: nstr.optional(), player_id: nstr.optional(), // qb: the usual starter; usage: who sits
  mate: z.string().optional(), mate_id: z.string().optional(), unit: z.string().optional(), // usage
  value: nnum, other: nnum, games: num, games_other: num,
  direction: z.string().optional(),
  sentence: z.string(),
  sub: nstr.default(null),
  label_text: nstr.default(null), // what history says about splits like this one
})
export type StatSplit = z.infer<typeof StatSplit>
export const GameSplits = z.looseObject({ as_of_week: num, home: z.array(StatSplit), away: z.array(StatSplit) })
export type GameSplits = z.infer<typeof GameSplits>

export const Game = GameRow.extend({
  contributions: z.record(z.string(), Contribution),
  edges: z.record(z.string(), z.looseObject({ favors: nstr, strength_pct: nnum })),
  features: z.record(z.string(), z.looseObject({ group: nstr, home: nnum.optional(), away: nnum.optional(), game: nnum.optional() })),
  tendencies: z.array(Tendency),
  injuries: z.array(Injury),
  narrative: Narrative.nullable(),
  market_history: z.array(LinePoint).default([]),
  market_events: z.array(MarketEvent).default([]),
  books: Books.nullable().default(null),
  swings: z.array(Swing).default([]),
  news: GameNews.nullable().default(null),
  strong_calls: z.array(StrongCall).default([]),
  key_players: KeyPlayers.nullable().default(null), // the latest claims before kickoff (ADR 0027)
  lineups: Lineups.nullable().default(null), // the formation map's starters (ADR 0027, M24.5)
  health: GameHealth.nullable().default(null), // each side's share of full strength (M24.7)
  player_analysis: PlayerAnalysis.nullable().default(null), // M32: matchup claims and who steps in
  today: Today.nullable().default(null), // the latest preview score: not a lock, never graded
  expected_score: ExpectedScore.nullable().default(null), // the locked total split by the headline spread: context (ADR 0024)
  matchups: Matchups.nullable().default(null), // what each side's habits imply, in points a game (ADR 0028)
  paths: UpsetPaths.nullable().default(null), // how the underdog wins: conditions with history, never a probability
  paths_outcome: PathsOutcome.nullable().default(null), // finished games: which conditions the dog met
  edge_cards: z.array(EdgeSide).nullable().default(null), // both teams' levers; null without a line
  lean: Lean.nullable().default(null), // the ledger's use candidates against the market (M25.6)
  form: GameForm.nullable().default(null).catch(null), // recent form, upcoming games only (M34): context
  splits: GameSplits.nullable().default(null).catch(null), // stat splits, upcoming games only (M37): context
  last_games: LastGames.nullable().default(null).catch(null), // each team's last four results before kickoff (M39)
})

// --------------------------------------------------------------------------- retrospective
// Mirrors src/nfl/retro/schema.py (ADR 0016). Separate files (site/retro/<id>.json,
// site/recap_<season>_<ww>.json); a 404 means not built yet. Swing points are from the named team's
// view (positive = helped it); pp is toward home; value is the drop-one log-loss change.

const RetroKind = z.enum(['approach', 'ensemble', 'reference', 'global'])

export const Efficiency = z.looseObject({
  metric: z.string(),
  unit_side: z.enum(['off', 'def']),
  label: z.string(),
  unit: z.string(),
  higher_is_better: z.boolean(),
  game: nnum, // from schema 8, garbage-time snaps count a quarter (as in season and league)
  game_all: nnum.default(null), // this game with every snap in full; schema 8
  season: nnum,
  league: nnum,
  league_lo: nnum.default(null),
  league_hi: nnum.default(null),
  season_games: num,
})

export const LuckFactor = z.looseObject({
  factor: z.string(),
  label: z.string(),
  actual: num,
  expected: num,
  unit: z.string(),
  attempts: nnum,
  swing_pts: num,
  partly_skill: z.boolean().default(false),
  sentence: z.string(),
})

export const TeamRetro = z.looseObject({
  team: z.string(),
  score: num,
  efficiency: z.array(Efficiency),
  luck: z.array(LuckFactor),
  luck_net: num,
})

export const GradedPick = z.looseObject({
  model_id: z.string(),
  label: z.string(),
  kind: RetroKind,
  status: z.string(),
  p_home: num,
  pick: z.string(),
  p_pick: num,
  right: z.boolean().nullable(),
  log_loss: num,
  spread_home: nnum,
  spread_error: nnum,
  best: z.boolean(),
})

export const GroupValue = z.looseObject({ group: z.string(), label: z.string(), pp: num, value: num })

export const Attribution = z.looseObject({
  model_id: z.string(),
  label: z.string(),
  groups: z.array(GroupValue),
  most_valuable: nstr,
})

export const Phase = z.looseObject({
  phase: z.string(), label: z.string(), note: z.string(), home: nnum, away: nnum,
  home_text: z.string(), away_text: z.string(), leader: z.enum(['home', 'away']).nullable(),
  // retro schema 9; older records lack them
  group: z.enum(['moving', 'downs', 'hidden']).nullish(),
  home_detail: nstr.optional(),
  away_detail: nstr.optional(),
})

export const WpPlay = z.looseObject({
  play_id: num,
  t: num,
  qtr: num,
  clock: z.string(),
  team: nstr,
  p_before: num,
  p_after: num,
  wpa: num,
  factor: nstr,
  text: z.string(),
})

const WpPoint = z.tuple([num, num])

export const WpSeries = z.looseObject({
  model: z.string(),
  points: z.array(WpPoint),
  end_t: num,
  ot: z.boolean(),
  plays: z.array(WpPlay),
  winner_low: WpPoint.nullable(),
})

/** One play of a drive (retro schema 9). `yl` is yards from the offense's own goal line; `wpa` the home team's change in win chance. */
export const DrivePlay = z.looseObject({
  play_id: num,
  t: num,
  qtr: num,
  clock: z.string(),
  team: nstr,
  down: nnum,
  togo: nnum,
  yl: nnum,
  kind: z.string(), // pass, run, sack, punt, field_goal, extra_point, kickoff, penalty, kneel, spike, two_point
  yards: nnum,
  text: z.string(),
  tags: z.array(z.string()).default([]), // td, def_td, int, fumble_lost, downs, fg_good, fg_miss, fg_blocked, blocked, safety, penalty, first_down
  wpa: nnum,
  key: z.boolean(),
})

export const Drive = z.looseObject({
  n: num,
  team: z.string(),
  qtr: num,
  t0: num,
  t1: num,
  start_yl: nnum,
  end_yl: nnum,
  plays: nnum,
  result: nstr,
  // retro schema 9; older records lack them
  away_score: nnum.optional(),
  home_score: nnum.optional(),
  turnover: nstr.optional(), // interception, fumble, downs, punt_return, kick_return, blocked_kick
  defense_td: z.boolean().optional(),
  snaps: z.array(DrivePlay).nullish(),
})

export const StoryPlay = z.looseObject({
  play_id: num, t: num, qtr: num, clock: z.string(), team: nstr, text: z.string(), wpa: num,
})

/** A stretch of the game (retro schema 9): a scoring run, traded scores, or the finish. Scores are at its end. */
export const Stretch = z.looseObject({
  kind: z.enum(['run', 'traded', 'finish']),
  label: z.string(),
  team: nstr,
  t0: num,
  t1: num,
  away_pts: num,
  home_pts: num,
  away_score: num,
  home_score: num,
  sentence: z.string(),
  plays: z.array(StoryPlay),
})

export const GameStory = z.looseObject({
  lede: z.string(),
  half_away: num,
  half_home: num,
  lead_changes: num,
  winner_max_deficit: num,
  stretches: z.array(Stretch),
  sealed: StoryPlay.nullable(),
})

export const DeservedFactor = z.looseObject({
  factor: z.string(),
  label: z.string(),
  note: z.string(),
  home: nnum,
  away: nnum,
  pts: nnum, // part of the deserved margin toward home; null on a context row
  weighted: z.boolean(),
  leader: z.enum(['home', 'away']).nullable(),
  // retro schema 9: points per unit of home − away difference, and each side's value in words
  per_unit: nnum.optional(),
  home_detail: nstr.optional(),
  away_detail: nstr.optional(),
})

/** Deserved to win (retro schema 8): who the plays said should have won, garbage time down-weighted and the bounces evened. */
export const Deserved = z.looseObject({
  p_home: num,
  winner: z.string(),
  margin_home: num,
  matches_result: z.boolean().nullable(),
  gap_home: num,
  factors: z.array(DeservedFactor),
  garbage_t: nnum,
  garbage_clock: nstr,
  snaps: num,
  snaps_full: num,
  snaps_weighted: num,
  sentence: z.string(),
  k: nnum.optional(), // retro schema 9: p_home = 1 / (1 + exp(−k · margin_home))
})

/** Player stats (retro schema 10, ADR 0036): one player's box-score line; `stats` keys by section. */
export const BoxLine = z.looseObject({
  player_id: z.string(),
  name: z.string(),
  pos: z.string(),
  team: z.string(),
  stats: z.record(z.string(), nnum),
  epa: nnum.optional(),
})

export const TeamBox = z.looseObject({
  team: z.string(),
  passing: z.array(BoxLine).default([]),
  rushing: z.array(BoxLine).default([]),
  receiving: z.array(BoxLine).default([]),
  defense: z.array(BoxLine).default([]),
  kicking: z.array(BoxLine).default([]),
})

/** A player whose game stood out against his own season to date (earlier games only). */
export const Standout = z.looseObject({
  kind: z.enum(['top', 'breakout', 'nowhere', 'off_day', 'defense']),
  player_id: z.string(),
  name: z.string(),
  pos: z.string(),
  team: z.string(),
  line: z.string(),
  value: nnum,
  usual: nnum,
  n_prior: num,
  sentence: z.string(),
  score: nnum.optional(),
})

export const GamePlayers = z.looseObject({ home: TeamBox, away: TeamBox, standouts: z.array(Standout) })

export const RetroGame = z.looseObject({
  schema_version: z.string(),
  game_id: z.string(),
  season: num,
  week: num,
  kickoff_utc: z.string(),
  away: z.string(),
  home: z.string(),
  result: z.looseObject({ home_score: num, away_score: num, margin: num }),
  built_at: z.string(),
  pbp_snapshot_ts: z.string(),
  expectations_version: z.string(),
  headlines: z.array(z.string()),
  played_like: z.looseObject({
    p_home: num, favored: z.string(), matches_result: z.boolean().nullable(), sentence: z.string(),
    // what went in; retros from before schema 3 lack them
    home_epa: nnum.default(null), away_epa: nnum.default(null), home_success: nnum.default(null), away_success: nnum.default(null), p_base: nnum.default(null),
  }),
  deserved: Deserved.nullish(), // retros from before schema 8 lack it
  phases: z.array(Phase).default([]), // retros from before schema 3 lack it
  teams: z.looseObject({ home: TeamRetro, away: TeamRetro }),
  predictions: z.array(GradedPick),
  best_model: nstr,
  attribution: z.array(Attribution),
  wp_series: WpSeries.nullish(), // retros from before schema 6 lack both
  drives: z.array(Drive).nullish(),
  story: GameStory.nullish(), // retro schema 9
  players: GamePlayers.nullish(), // retro schema 10; null until nflverse's player stats have the game
})

export const RecapModel = z.looseObject({
  model_id: z.string(),
  label: z.string(),
  kind: RetroKind,
  n: num,
  right: num,
  log_loss: num,
  vs_market: nnum,
  rank: num,
})

const RecapGame = z.looseObject({ game_id: z.string(), away: z.string(), home: z.string(), value: num, sentence: z.string() })
const BoldCall = z.looseObject({
  game_id: z.string(), away: z.string(), home: z.string(), model_id: z.string(), label: z.string(), pick: z.string(),
  p_pick: num, log_loss: num, earned: num, sentence: z.string(),
})
const RecapTeam = z.looseObject({ team: z.string(), game_id: z.string(), luck_net: num, sentence: z.string() })

export const WeekRecap = z.looseObject({
  schema_version: z.string(),
  season: num,
  week: num,
  built_at: z.string(),
  games: z.array(z.string()),
  best_model: nstr,
  models: z.array(RecapModel),
  upsets: z.array(RecapGame),
  misread: z.array(RecapGame),
  luckiest: z.array(RecapTeam),
  unluckiest: z.array(RecapTeam),
  note: z.string(),
  best_call: BoldCall.nullable().default(null),
  costliest_call: BoldCall.nullable().default(null),
  standouts: z.array(Standout.extend({ game_id: z.string() })).default([]), // schema 10: the week's best games, breakouts, underperformers (kind off_day)
})

// ------------------------------------------------------------------------------------- tracker

/** The Student against its football-only twin over live graded games (ADR 0032). */
export const NewsEffect = z.looseObject({
  games: num,
  moved: num,
  mean_abs_pts: nnum,
  delta_log_loss: nnum, // negative = the news helped
  better: num.optional(), // M38: moved games the news scored better / worse on
  worse: num.optional(),
  lo: nnum,
  hi: nnum,
})
export type NewsEffect = z.infer<typeof NewsEffect>

export const Tracker = z.looseObject({
  schema_version: z.string(),
  season: num,
  seasons: z.array(z.looseObject({ season: num, model_id: z.string(), n: num, log_loss: num, brier: num, ece: nnum, spread_mae: nnum })),
  current_season: z.array(z.looseObject({ model_id: z.string(), week: num, n: num, n_live: num.optional(), cum_log_loss: num, live: z.boolean() })),
  weeks_tracked: z.record(z.string(), num),
  news_effect: NewsEffect.nullable().default(null),
  // where a line's model version changed (first live row with a new config hash); rows before it were scored by the old version
  model_changes: z.array(z.looseObject({ model_id: z.string(), season: num, week: num, lock_ts: z.string(), label: z.string() })).default([]),
  backtest: z.array(
    z.looseObject({
      model_id: z.string(), seasons: num, first_season: num, last_season: num, n_games: num,
      log_loss: num, ll_lo: num, ll_hi: num, d_vs_market: nnum, d_lo: nnum, d_hi: nnum,
    }),
  ),
  reliability: z.array(z.looseObject({ model_id: z.string(), bin: num, n: num, mean_p: num, hit_rate: num })),
  divergence: z.array(
    z.looseObject({
      model_id: z.string(), bucket: z.string(), n: num, lean_win_rate: nnum, market_expected_rate: nnum,
      model_log_loss: nnum, market_log_loss: nnum,
    }),
  ),
  ledger: z.array(
    z.looseObject({
      model_id: z.string(), kind: z.string(), bets: num, wins: num, losses: num, pushes: num,
      units: nnum, roi: nnum, clv: nnum,
      roi_lo: nnum.optional(), roi_hi: nnum.optional(), no_edge_roi: nnum.optional(),
      win_rate: nnum.optional(), need_rate: nnum.optional(),
    }),
  ),
  ledger_seasons: z.array(
    z.looseObject({ model_id: z.string(), season: num, bets: num, live_bets: num, units: num, no_edge_units: num }),
  ).optional(),
  strong_calls: z
    .looseObject({
      gap: num,
      first_lock: nstr.default(null),
      record: z.array(z.looseObject({ model_id: z.string(), n: num, decided: num, right: num, log_loss: nnum, market_log_loss: nnum, moved_toward: num, with_close: num })),
      calls: z.array(StrongCall).default([]),
    })
    .nullable()
    .default(null),
  // student_total at live locks (ADR 0024): context, never in the headline scorecard
  // player impact claims (ADR 0027): graded when the player is ruled Out, against the line's move
  player_claims: z
    .looseObject({ first_pass: z.string(), claims: num, graded: num, mean_expected: nnum, mean_moved: nnum, rows: z.array(PlayerClaimGrade) })
    .nullable()
    .default(null),
  totals: z
    .looseObject({ first_lock: nstr.default(null), weeks: num, n: num, mae: nnum.default(null), market_mae: nnum.default(null), side_right: num, side_n: num })
    .nullable()
    .default(null),
  leans: LeansRecord.nullable().default(null), // M25.6: the leans' live record from 2026 Week 10
})

// --------------------------------------------------------------------------------- hypotheses

export const SeasonPoint = z.looseObject({
  season: num, n_games: num, n_edge: num, edge_wins: num.optional(), edge_win_rate: nnum,
  improvement: nnum, skill_pct: nnum,
})
export const Hypotheses = z.looseObject({
  schema_version: z.string(),
  generated_at: z.string(),
  trained_seasons: z.array(num),
  n_games: num,
  features: z.array(
    z.looseObject({
      feature: z.string(), label: z.string(), group: nstr, verdict: z.string(), description: nstr.optional(),
      unit: nstr.optional(), effect_pp: num, effect_lo_pp: num, effect_hi_pp: num, marginal_pp: num,
      sentence: z.string(), coverage: z.string(), first_season: nnum.optional(), share_nonnull: nnum.optional(),
      personas: z.array(z.looseObject({ id: z.string(), name: z.string(), w: num })),
    }),
  ),
  by_season: z.looseObject({
    first_scored: num,
    items: z.record(
      z.string(),
      z.looseObject({
        kind: z.string(), label: z.string(), description: nstr.optional(), unit: nstr.optional(), group: nstr.optional(),
        pooled: z.looseObject({
          n_games: num, edge_win_rate: nnum, improvement: nnum, skill_pct: nnum.optional(),
          best_season: nnum.optional(), worst_season: nnum.optional(),
        }),
        series: z.array(SeasonPoint),
        sentence: z.string(),
      }),
    ),
  }),
})

// ------------------------------------------------------------------------------------ coaches

const MetricSummary = z.looseObject({ pct: nnum, dev: nnum, spread: nnum, seasons: num })
export const CoachSummary = z.looseObject({
  n_seasons: num,
  first_season: nnum,
  last_season: nnum,
  teams: z.array(z.string()),
  n_teams: num,
  spread: nnum,
  consistency: nstr, // "very consistent" | "fairly consistent" | "changes a lot"
  target: num,
  history: z.string(),
  sentence: z.string().optional(),
  metrics: z.record(z.string(), MetricSummary),
})
export const CoachSeason = z.looseObject({
  season: num,
  team: z.string(),
  source: z.string(),
  partial: z.boolean(),
  qb: z.looseObject({ name: z.string(), dropbacks: num, epa: nnum }).nullable(),
  metrics: z.record(z.string(), z.looseObject({ rate: nnum, pct: nnum, n: num, league: nnum })),
})
export const CoachSide = z.looseObject({
  side: z.enum(['off', 'def']),
  role: z.string(),
  seasons: z.array(CoachSeason),
  summary: CoachSummary.nullable(),
})
export const TeamCaller = z.looseObject({
  name: z.string(),
  source: z.string(),
  is_head_coach: z.boolean(),
  has_history: z.boolean(),
  prior: CoachSummary.nullable().optional(),
  sentence: z.string(),
})
export const Coaches = z.looseObject({
  generated_at: z.string(),
  current_season: num,
  decay: num.optional(),
  metrics: z.record(
    z.string(),
    z.looseObject({
      side: z.enum(['off', 'def']), label: z.string(), kind: z.string(), noun: z.string(),
      hi: z.string(), lo: z.string(), help: z.string(), unit: z.string(),
    }),
  ),
  consistency_thresholds: z.looseObject({ very: num, fairly: num }),
  note: z.string(),
  people: z.array(z.looseObject({ name: z.string(), sides: z.array(CoachSide) })),
  teams: z.record(
    z.string(),
    z.looseObject({ head_coach: nstr, team_printed: nstr.optional(), off: TeamCaller.nullable(), def: TeamCaller.nullable() }),
  ),
  /** season -> side -> metric -> league rate */
  league: z.record(z.string(), z.record(z.string(), z.record(z.string(), nnum))),
})

// ------------------------------------------------------------------------------ diy and season

export const DiyMatrix = z.looseObject({
  version: num,
  groups: z.array(z.string()),
  inactive: z.array(z.string()),
  first_scored: num,
  n: num,
  columns: z.looseObject({
    game_id: z.array(z.string()), season: z.array(num), week: z.array(num), y: z.array(num),
    warmup: z.array(z.union([num, z.boolean()])), mkt_p: z.array(nnum),
  }),
  c: z.record(z.string(), z.array(num)),
  personas: z.record(z.string(), z.looseObject({ name: z.string(), intercept: num, W: z.record(z.string(), num) })),
  student_fitted: z.record(z.string(), z.looseObject({ intercept: num, W: z.record(z.string(), num) })),
})

export const SeasonFile = z.looseObject({
  version: num,
  season: num,
  groups: z.array(z.string()),
  n: num,
  game_id: z.array(z.string()),
  week: z.array(num),
  home: z.array(z.string()),
  away: z.array(z.string()),
  kickoff: z.array(nstr),
  result: z.array(nnum),
  home_won: z.array(num),
  market_p: z.array(nnum),
  c: z.record(z.string(), z.array(num)),
})

export const Audit = z.looseObject({
  schema_version: z.string(),
  freshness: z.record(z.string(), z.string()),
  null_rates: z
    .array(z.looseObject({ tbl: z.string(), season: num, col: z.string(), n_rows: num, n_null: num, null_rate: num }))
    .optional(),
})

export type Meta = z.infer<typeof Meta>
export type Approach = z.infer<typeof Approach>
export type Group = z.infer<typeof Group>
export type Member = z.infer<typeof Member>
export type Slate = z.infer<typeof Slate>
export type CardData = z.infer<typeof CardData>
export type GameRow = z.infer<typeof GameRow>
export type ModelPick = z.infer<typeof ModelPick>
export type Game = z.infer<typeof Game>
export type Contribution = z.infer<typeof Contribution>
export type Tendency = z.infer<typeof Tendency>
export type Narrative = z.infer<typeof Narrative>
export type Tracker = z.infer<typeof Tracker>
export type Hypotheses = z.infer<typeof Hypotheses>
export type Coaches = z.infer<typeof Coaches>
export type CoachSide = z.infer<typeof CoachSide>
export type CoachSummary = z.infer<typeof CoachSummary>
export type TeamCaller = z.infer<typeof TeamCaller>
export type DiyMatrix = z.infer<typeof DiyMatrix>
export type Composites = z.infer<typeof Composites>
export type CustomMeta = z.infer<typeof CustomMeta>
export type CustomGame = z.infer<typeof CustomGame>
export type CustomSeason = z.infer<typeof CustomSeason>
export type SeasonFile = z.infer<typeof SeasonFile>
export type Audit = z.infer<typeof Audit>
export type RetroGame = z.infer<typeof RetroGame>
export type Deserved = z.infer<typeof Deserved>
export type DeservedFactor = z.infer<typeof DeservedFactor>
export type WpSeries = z.infer<typeof WpSeries>
export type WpPlay = z.infer<typeof WpPlay>
export type Drive = z.infer<typeof Drive>
export type DrivePlay = z.infer<typeof DrivePlay>
export type GameStory = z.infer<typeof GameStory>
export type Stretch = z.infer<typeof Stretch>
export type StoryPlay = z.infer<typeof StoryPlay>
export type BoxLine = z.infer<typeof BoxLine>
export type TeamBox = z.infer<typeof TeamBox>
export type Standout = z.infer<typeof Standout>
export type GamePlayers = z.infer<typeof GamePlayers>
export type Leader = z.infer<typeof Leader>
export type TeamLeaders = z.infer<typeof TeamLeaders>
export type TeamRetro = z.infer<typeof TeamRetro>
// ---------------------------------------------------------------------------------- teams (ADR 0019)

export const TeamFeature = z.looseObject({
  id: z.string(),
  label: z.string(),
  short: z.string(), // axis label, at most 22 characters
  description: z.string(),
  unit: z.string(),
  group: z.string(),
  group_name: z.string(),
  better: z.enum(['higher', 'lower']).nullable(), // null: a style or neutral measure, no good or bad
  n: num,
  mean: num,
  lo: num,
  q1: num,
  med: num,
  q3: num,
  hi: num,
})

export const TeamGame = z.looseObject({
  id: z.string(),
  week: num,
  opp: z.string(),
  home: z.boolean(),
  pf: nnum, // null until played
  pa: nnum,
})

/** A unit's rank (M36, nfl.units): one per unit, the same on every page. Shares are 0-1. */
export const UnitRank = z.looseObject({
  rank: num,
  of: num,
  score: num, // 50 = league middle, 10 = one spread of teams, higher is better
  plays: num,
  epa_pp: num, // a defense: allowed
  success: num,
  explosive: num,
  epa_rank: num,
  success_rank: num,
  explosive_rank: num,
  adj_epa_pp: nnum, // against average opponents, a separate figure (not in the rank)
  adj_rank: nnum,
  sched_rank: nnum, // 1 = the toughest opponents faced
})
export type UnitRank = z.infer<typeof UnitRank>

export const TeamRow = z.looseObject({
  conference: z.string(),
  division: z.string(),
  wins: num,
  losses: num,
  ties: num,
  games_played: num,
  points_for: num.default(0),
  points_against: num.default(0),
  through_week: nnum.default(null), // the week of the latest result in the record
  last_game_id: nstr.default(null),
  next_game_id: nstr.default(null),
  games: z.array(TeamGame).default([]),
  values: z.record(z.string(), num), // a missing value is an absent key
  pct: z.record(z.string(), num).optional(), // 0-100 by raw value, 100 = highest value
  rank: z.record(z.string(), num).optional(), // 1 = best by `better`; 1 = highest when better is null
  units: z.record(z.string(), UnitRank).optional(), // off, def, pass_off, pass_def, run_off, run_def
})

export const TeamsFile = z.looseObject({
  schema_version: z.string(),
  generated_at: z.string(),
  season: num,
  week: num,
  as_of: z.string(),
  features: z.array(TeamFeature),
  teams: z.record(z.string(), TeamRow),
  units_basis: z.enum(['season', 'last_season']).nullable().optional(), // where the unit ranks come from
})

export type Efficiency = z.infer<typeof Efficiency>
export type LuckFactor = z.infer<typeof LuckFactor>
export type GradedPick = z.infer<typeof GradedPick>
export type Attribution = z.infer<typeof Attribution>
export type WeekRecap = z.infer<typeof WeekRecap>
export type TeamFeature = z.infer<typeof TeamFeature>
export type TeamGame = z.infer<typeof TeamGame>
export type TeamRow = z.infer<typeof TeamRow>
export type TeamsFile = z.infer<typeof TeamsFile>

// ------------------------------------------------------------------------------------- league

/** One team's standing today (ADR 0019). `seed_today` is null outside the top seven of its conference. */
export const LeagueTeam = z.looseObject({
  team: z.string(),
  conf: z.string(),
  div: z.string(),
  w: num,
  l: num,
  t: num.default(0),
  pct: num,
  div_rec: z.string(),
  conf_rec: z.string(),
  pf: num,
  pa: num,
  left: num,
  div_rank: num,
  seed_today: nnum.default(null),
})

export const LeagueOddsTeam = z.looseObject({
  playoffs: num,
  division: num,
  bye: num,
  seed: z.array(num), // P(seed k), seven numbers
  rounds: z.looseObject({ div: num, conf: num, sb: num, champ: num }),
  wins: z.looseObject({ mean: num, lo: num, hi: num }), // lo and hi are the p10 and p90
})

/** One variant (the Student or the market). `sources` keys vary by variant, so it is a record of counts. */
export const LeagueVariant = z.looseObject({
  sources: z.record(z.string(), num).default({}),
  teams: z.record(z.string(), LeagueOddsTeam),
  /** M26.2: logit ratings and home term that price playoff games in the browser's what-if. */
  ratings: z.record(z.string(), num).default({}),
  home_term: num.default(0),
})

/** M26.2: a finished regular-season game; the browser's tiebreaks need every result. */
export const LeaguePlayed = z.looseObject({ week: num, home: z.string(), away: z.string(), home_score: num, away_score: num })

export const LeagueSwing = z.looseObject({ team: z.string(), if_home_win: num, if_away_win: num })

/** A remaining game. Swings come from the Student runs and only list teams past the reporting thresholds. */
export const LeagueGame = z.looseObject({
  game_id: z.string(),
  week: num,
  kickoff: nstr.default(null),
  home: z.string(),
  away: z.string(),
  p_student: nnum.default(null),
  p_market: nnum.default(null),
  market_source: nstr.default(null),
  leverage_total: num.default(0),
  swings: z.array(LeagueSwing).default([]),
  n_home_wins: num.default(0), // Student runs on each branch
  n_away_wins: num.default(0),
})

export const LeagueHistoryPoint = z.looseObject({ week: num, student: nnum.default(null), market: nnum.default(null) })

/** The furthest round a past team reached: wc, div, conf, sb, champ, or null. */
export const SimilarNeighbour = z.looseObject({
  season: num,
  team: z.string(), // as printed then (SD, OAK, STL)
  dist: num,
  rec_then: z.string(), // "6-2"
  final: z.string(), // "7-9-0"
  playoffs: z.boolean(),
  round: nstr.default(null),
  profile: z.array(num).default([]), // percentile by `measures` order
  closest: z.array(z.string()).default([]), // measure ids
  furthest: z.array(z.string()).default([]),
})

/** One flag from the fixed list of measures (docs: .notes/plans/similar-insights.md). `flagged` and `others` are [hits, n]. */
export const SimilarFlag = z.looseObject({
  kind: z.enum(['red', 'strength', 'fine']),
  measure: z.string(),
  label: z.string(),
  rank: num,
  quarter: z.enum(['bottom', 'top']),
  outcome: z.enum(['made', 'conf']),
  peers: z.string(), // "5-2"
  flagged: z.tuple([num, num]),
  others: z.tuple([num, num]),
})

/** What the nearest team-seasons did (descriptive, ADR 0019). `rounds` count reaching that round or beyond, of the `k_summary` nearest. */
export const SimilarTeam = z.looseObject({
  games_played: num,
  record: z.string().default(''),
  k_summary: num,
  made_playoffs: num,
  rounds: z.looseObject({ div: num, conf: num, sb: num, champ: num }),
  profile: z.array(num).default([]),
  pool: z.looseObject({ seasons: z.tuple([num, num]), n: num }).optional(),
  peers: z.looseObject({ made: num, n: num }).nullable().default(null), // everyone on exactly this record
  nearest: z.array(SimilarNeighbour).default([]),
  flags: z.array(SimilarFlag).default([]),
})

/** site/similar.json: its own file, read only by the Similar seasons tab. */
export const SimilarFile = z.looseObject({
  schema_version: z.string(),
  season: num,
  as_of: z.string(),
  measures: z.array(z.looseObject({ id: z.string(), label: z.string() })),
  teams: z.record(z.string(), SimilarTeam).default({}), // a team under four games has no entry
})

export const LeagueFile = z.looseObject({
  schema_version: z.string(),
  season: num,
  generated_at: z.string(),
  as_of: z.string(),
  through_week: nnum.default(null),
  n_sims: num,
  seed: num.optional(),
  shock_sigma: num,
  tiebreak: z.string().optional(),
  teams: z.array(LeagueTeam),
  odds: z.looseObject({ student: LeagueVariant, market: LeagueVariant }),
  games: z.array(LeagueGame).default([]),
  played: z.array(LeaguePlayed).default([]),
  history: z.record(z.string(), z.array(LeagueHistoryPoint)).default({}),
})

export type LeagueTeam = z.infer<typeof LeagueTeam>
export type LeagueOddsTeam = z.infer<typeof LeagueOddsTeam>
export type LeaguePlayed = z.infer<typeof LeaguePlayed>
export type LeagueVariant = z.infer<typeof LeagueVariant>
export type LeagueSwing = z.infer<typeof LeagueSwing>
export type LeagueGame = z.infer<typeof LeagueGame>
export type SimilarNeighbour = z.infer<typeof SimilarNeighbour>
export type SimilarTeam = z.infer<typeof SimilarTeam>
export type SimilarFlag = z.infer<typeof SimilarFlag>
export type SimilarFile = z.infer<typeof SimilarFile>
export type LeagueHistoryPoint = z.infer<typeof LeagueHistoryPoint>
export type LeagueFile = z.infer<typeof LeagueFile>

/** `site/team/<code>.json` (ADR 0021, 0022): one team's staff, evidence and tendencies. */
const TeamSpell = z.looseObject({
  role: z.string(), // HC, OC, DC, OFF_PC, DEF_PC
  name: z.string(),
  start_week: num,
  end_week: nnum.default(null),
  evidence: z.string(),
  confirmed: z.boolean(),
  source_url: nstr.default(null),
})
const TeamChange = TeamSpell.extend({ replaced: nstr.default(null) })
const UnitCaller = z.looseObject({
  name: z.string(),
  confirmed: z.boolean(), // false: this is the coordinator, and nobody is named as the play-caller
  is_head_coach: z.boolean(),
  evidence: nstr.default(null),
  source_url: nstr.default(null),
  situation: nstr.default(null),
  situation_text: nstr.default(null),
  career: z.array(z.looseObject({ team: z.string(), from: num, to: num })).default([]),
  traits: z.array(z.looseObject({ metric: z.string(), label: z.string(), pct: num, seasons: num, first: num, last: num.optional(), lo: z.string(), hi: z.string() })).default([]),
})
const TeamExpected = z.looseObject({
  pct: num, // 0 to 1, the share of the league below
  miss: nnum.default(null), // typical miss on the same scale; null where no cell was measured
  weight_on_caller: num,
  strength: z.enum(['fair', 'weak']),
})
const TeamSeasonValue = z.looseObject({ pct: num, rate: num, rank: num, of: num })
const TeamMetric = z.looseObject({
  metric: z.string(),
  caller_past: z.looseObject({ pct: num, seasons: num, first: num, last: num.optional() }).nullable().default(null), // the caller's confirmed calling seasons before this one
  lean: z.enum(['caller', 'team', 'both']).nullable().default(null), // which past has predicted best, per the study
  label: z.string(),
  help: z.string(),
  unit: z.string(), // pct, seconds, epa
  lo: z.string(), // the axis's ends: less and more, shorter and longer
  hi: z.string(),
  expected: TeamExpected.nullable(),
  caller_seasons: num,
  caller_teams: z.array(z.string()).default([]),
  team_last: TeamSeasonValue.extend({ season: num }).nullable(),
  observed: TeamSeasonValue.extend({ n: num }).nullable(), // charted measures: null until the spring drop
})
const TeamUnit = z.looseObject({
  caller: UnitCaller.nullable(),
  live: z.array(TeamMetric),
  charted: z.array(TeamMetric),
})
const CoachProfile = z.looseObject({ tree: nstr.default(null), known_for: nstr.default(null), sources: z.array(z.string()) })
export const TeamFile = z.looseObject({
  profiles: z.record(z.string(), CoachProfile).default({}), // sourced, by name; only people on this staff
  schema_version: z.string(),
  team: z.string(),
  season: num,
  week: num, // the next week to be played
  through_week: nnum.default(null),
  generated_at: z.string(),
  staff: z.looseObject({ current: z.array(TeamSpell), changes: z.array(TeamChange) }),
  other_starter_weeks: z.array(z.looseObject({ week: num, qb: z.string() })).default([]),
  units: z.looseObject({ off: TeamUnit, def: TeamUnit }),
  availability: TeamAvailability.nullable().default(null), // ADR 0027: top starters by value, statuses
  health: TeamHealth.nullable().default(null), // M24.7: how far from full strength, by week
  leaders: TeamLeaders.nullable().default(null), // M31.7, ADR 0036: season leaders over games played
  analysis: TeamAnalysis.nullable().default(null), // M32: lately, this week's claims, who steps in
  form: TeamForm.nullable().default(null).catch(null), // M34: recent form going into the coming week
  splits: z.array(StatSplit).default([]).catch([]), // M37: stat splits going into the coming week
})
export type TeamFile = z.infer<typeof TeamFile>
export type TeamUnit = z.infer<typeof TeamUnit>
export type TeamMetric = z.infer<typeof TeamMetric>
export type UnitCaller = z.infer<typeof UnitCaller>
export type TeamChange = z.infer<typeof TeamChange>
export type CoachProfile = z.infer<typeof CoachProfile>


// ------------------------------------------------------------------------------- betting guide
// site/betting_math.json and site/betting_week.json (src/nfl/betting/site.py, ADR 0033). The math
// file is the study of 20 seasons of lines; the week file is this week's card, the card's record and
// the closing lines the private bet log grades against. Per-period keys (`roi_2006-2015`, `roi_2026`)
// move with the calendar, so the bands are loose objects and the page finds the periods by key.

const MathBand = z.looseObject({
  band: z.string(),
  n: num,
  roi: nnum,
  roi_lo: nnum,
  roi_hi: nnum,
  win_rate: nnum,
  p_mkt: nnum,
  breakeven: nnum,
  median_price: nnum,
  bias: nnum,
  label: z.string(),
  prices: z.string(),
  vig_points: nnum,
})
const PickWinnerBand = z.looseObject({ band: z.string(), n: num, roi: nnum, roi_lo: nnum, roi_hi: nnum, win_rate: nnum })
const ParlayRow = z.looseObject({
  legs: num,
  n: num,
  roi: nnum,
  roi_lo: nnum,
  roi_hi: nnum,
  sd_per_bet: nnum,
  hit_rate: nnum,
  market_hit_rate: nnum,
  p_losing_season: nnum,
  p_season_down_10u: nnum,
  median_season_units: nnum,
  compounded_single_roi: nnum,
})
const StakingRow = z.looseObject({
  bets_per_week: num,
  strategy: z.string(),
  label: z.string(),
  median_end: nnum,
  p5_end: nnum,
  p95_end: nnum,
  p_lose_half: nnum,
  p_down: nnum,
  avg_stake_pct: nnum,
  bets_per_season: nnum,
})
const TargetedRule = z.looseObject({
  key: z.string(),
  label: z.string(),
  n: num,
  roi: nnum,
  roi_lo: nnum,
  roi_first: nnum,
  roi_second: nnum,
  roi_2021_2025: nnum,
  n_2021_2025: nnum,
  neighbour_roi: nnum,
  checks: z.looseObject({ both_halves: z.boolean(), range_above_zero: z.boolean(), recent: z.boolean(), neighbour_agrees: z.boolean() }),
  passes: z.boolean(),
  by_five_years: z.array(z.looseObject({ from: num, n: num, roi: nnum })),
})
// One bucket of the card's rules in history (`rules.<key>`); a bucket with no bets is just `{ n: 0 }`.
const RuleStat = z.looseObject({
  n: num,
  roi: nnum.default(null),
  roi_lo: nnum.default(null),
  roi_hi: nnum.default(null),
  roi_first: nnum.default(null),
  roi_second: nnum.default(null),
  roi_2021_2025: nnum.default(null),
  n_2021_2025: nnum.default(null),
  win_rate: nnum.default(null),
  seasons_up: nnum.default(null),
  seasons: nnum.default(null),
  per_week: nnum.default(null),
})
export const GuideRules = z.looseObject({
  target: RuleStat,
  lean_dog: RuleStat,
  lean: RuleStat,
  avoid: RuleStat,
  mid_fav: RuleStat,
  long: RuleStat,
  big_gap: RuleStat,
  no_view: RuleStat,
  model_pick: RuleStat,
  // ranking (guide-v1, wave 3): optional so an older live file still parses
  ranked: RuleStat.optional(),
  ranked_walk_forward: RuleStat.optional(),
  rest: RuleStat.optional(),
  cells: z.array(z.looseObject({ band: z.string(), cell: z.string(), n: num, roi: nnum, score: nnum })).optional(),
  lean_dog_bar: z.looseObject({
    neighbour_roi: nnum,
    neighbour_n: nnum,
    checks: z.looseObject({ both_halves: z.boolean(), range_above_zero: z.boolean(), recent: z.boolean(), neighbour_agrees: z.boolean() }),
    passes: z.boolean(),
  }),
  limits: z.looseObject({ lean_min: num, lean_max: num, max_targets: num, shrink_k: num.optional(), grades: z.array(z.looseObject({ min: num, grade: z.string() })).optional() }),
})
export type GuideRules = z.infer<typeof GuideRules>
export type RuleStat = z.infer<typeof RuleStat>

export const BettingMath = z.looseObject({
  schema_version: num,
  generated_at: z.string(),
  model: z.string(),
  model_version: nstr,
  games: num,
  seasons: z.tuple([num, num]),
  bands: z.array(MathBand),
  pick_winners: z.array(PickWinnerBand),
  parlays: z.array(ParlayRow),
  vig_compounding: z.array(z.looseObject({ hold: num, legs: num, roi: num })),
  staking: z.array(StakingRow),
  blend: z.array(z.looseObject({ season: num, w: num })),
  walk_forward: z.looseObject({
    rules_tried: num,
    walk_forward_roi: nnum,
    walk_forward_bets: num,
    best_in_hindsight_roi: nnum,
    median_rule_roi: nnum,
    seasons: z.array(z.looseObject({ season: num, bets: num, roi: nnum })),
    positive_both_halves: num,
  }),
  targeted: z.array(TargetedRule),
  key_margins: z.array(z.looseObject({ margin: num, share: num })),
  lands_on_3: num,
  fees: z.array(
    z.looseObject({ pool: z.string(), n: num, book: nnum, book_minus_10c: nnum, book_minus_20c: nnum, exchange: nnum, fee_2pct: nnum, fee_4pct: nnum }),
  ),
  exchange_fee: z.array(z.looseObject({ price_cents: num, fee_pct_of_stake: num, american_equiv: num })),
  rules: GuideRules,
})
export type BettingMath = z.infer<typeof BettingMath>
export type MathBand = z.infer<typeof MathBand>

const WeekMarket = z.looseObject({ as_of: z.string(), p_home: nnum, home_ml: nnum, away_ml: nnum, spread_home: nnum, total: nnum })
const WeekTotal = z.looseObject({
  side: z.string(),
  wind_mph: num,
  line: nnum,
  needed: z.looseObject({ american: num }),
  label: z.string().optional(),
  reason: z.string(),
})
// One team's side of a game. `view` is the card's call: target (back it), avoid (stay away) or none.
const WeekSide = z.looseObject({
  side: z.enum(['home', 'away']),
  team: z.string(),
  price: nnum,
  p_model: num,
  p_market: num,
  p_blend: num,
  gap: num,
  band: z.string(),
  view: z.enum(['target', 'avoid', 'none']),
  why: z.enum(['lean_dog', 'lean', 'mid_fav', 'long', 'big_gap', 'no_view', 'over_cap']),
  agree: num,
  model_pick: z.boolean(),
  needed: z.looseObject({ american: num, cents: num }),
  clears: z.boolean().nullable(),
  // how bets like this have done since 2006 (optional while an older live file is still served)
  cell: z.enum(['below', 'same', 'lean', 'big']).optional(),
  score: nnum.optional(),
  grade: z.enum(['A', 'B', 'C']).optional(),
  label: z.string().optional(),
  reason: z.string(),
})
export const CardGame = z.looseObject({
  game_id: z.string(),
  kickoff_utc: z.string(),
  away: z.string(),
  home: z.string(),
  started: z.boolean(),
  roof: nstr,
  market: WeekMarket.nullable(),
  sides: z.array(WeekSide),
  total: WeekTotal.nullable(),
  model_status: nstr,
})
const ClosingGame = z.looseObject({
  game_id: z.string(),
  week: num,
  kickoff_utc: z.string(),
  away: z.string(),
  home: z.string(),
  home_score: nnum,
  away_score: nnum,
  close: z.looseObject({ as_of: z.string(), p_home: nnum, home_ml: nnum, away_ml: nnum, spread_home: nnum, total: nnum }).nullable(),
})
export const BettingWeek = z.looseObject({
  schema_version: num,
  generated_at: z.string(),
  season: num,
  rule_version: z.string(),
  model: z.string(),
  model_version: nstr,
  stake_pct: num,
  max_targets: num,
  exchange_fee: num,
  card: z.looseObject({ week: num, games: z.array(CardGame), blend_w: num }),
  record: z.looseObject({
    rule_version: z.string(),
    rows: z.array(z.looseObject({ game_id: z.string(), week: num, view: z.string(), why: z.string(), side: z.string(), price: num, won: num, units: num })),
    summary: z.array(z.looseObject({ view: z.string(), bets: num, wins: num, losses: num, units: num, roi: nnum })),
  }),
  rules: GuideRules,
  closing: z.array(ClosingGame),
})
export type BettingWeek = z.infer<typeof BettingWeek>
export type CardGame = z.infer<typeof CardGame>
export type CardSide = z.infer<typeof WeekSide>
export type ClosingGame = z.infer<typeof ClosingGame>
