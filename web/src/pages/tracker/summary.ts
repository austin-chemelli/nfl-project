/**
 * The tracker's summary strip (ADR 0017): five tiles, each one statement a reader wants first,
 * linking to the tab that explains it. Pure functions over the contract so they are unit-tested.
 *
 * Reuses the section helpers (currentSummary, calibrationVerdict) rather than recomputing, and the
 * same GAP_BAND rule: smaller log-loss gaps are "about the same as the market", never a ranking.
 */
import type { Tracker } from '../../data/contract'
import { HEADLINE, SHORT } from '../../lib/models'
import { calibrationVerdict, currentSummary, GAP_BAND, type CurrentRow } from './helpers'
import type { YourRecord } from './yourRecord'

export type TabId = 'season' | 'backtest' | 'calibration' | 'bets' | 'you'

export type TileSpec = {
  id: string
  label: string
  value: string
  sub: string
  tab: TabId
  modelId?: string
}

const NAME = SHORT[HEADLINE]
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * `headline` is the line the page leads with: 'you' swaps the first tile for the reader's own unofficial
 * record (`yours`, scored in the browser); every other tile stays the Student's official one.
 */
export function summaryTiles(t: Tracker, headline: string = HEADLINE, yours: YourRecord | null = null): TileSpec[] {
  const cur = currentSummary(t.current_season)
  const first = headline === 'you' ? yourTile(yours) : vsMarketTile(cur.rows, headline)
  return [first, liveTile(cur), eloTile(cur.rows), calibrationTile(t), betsTile(t)]
}

/** "Your line vs the market": the same noise rule, from the browser-scored record (unofficial). */
function yourTile(rec: YourRecord | null): TileSpec {
  const base = { id: 'season', label: 'Your line vs the market', tab: 'you' as const, modelId: 'you' }
  const you = rec?.all.you
  const market = rec?.all.market
  if (!you || you.logLoss == null || market?.logLoss == null) return { ...base, value: '–', sub: 'unofficial · no games yet' }
  const delta = you.logLoss - market.logLoss
  const value = Math.abs(delta) < GAP_BAND ? 'Same as market' : delta > 0 ? 'Trails the market' : 'Beats the market'
  return { ...base, value, sub: `unofficial · ${plural(you.n, 'game')}` }
}

function vsMarketTile(rows: CurrentRow[], headline: string = HEADLINE): TileSpec {
  const name = SHORT[headline] ?? headline
  const line = rows.find((r) => r.model_id === headline)
  if (!line || line.delta == null) return { id: 'season', label: `${name} vs the market`, value: '–', sub: 'no graded games yet', tab: 'season', modelId: headline }
  const value = Math.abs(line.delta) < GAP_BAND ? 'Same as market' : line.delta > 0 ? 'Trails the market' : 'Beats the market'
  return {
    id: 'season', label: `${name} vs the market`, value, tab: 'season', modelId: headline,
    // log loss never alone (format.ts): the gap to the market, and the sample
    sub: Math.abs(line.delta) < GAP_BAND ? `within ${GAP_BAND} over ${plural(line.games, 'game')}` : `${line.delta.toFixed(3).replace('-', '')} ${line.delta > 0 ? 'behind' : 'ahead'}, ${plural(line.games, 'game')}`,
  }
}

function liveTile(cur: ReturnType<typeof currentSummary>): TileSpec {
  if (cur.liveGames === 0) return { id: 'live', label: 'Live games graded', value: 'None yet', sub: 'every number so far is backfill', tab: 'season' }
  return { id: 'live', label: 'Live games graded', value: String(cur.liveGames), sub: `over ${plural(cur.liveWeeks, 'week')}; the rest is backfill`, tab: 'season' }
}

/**
 * The model against Elo this season, the simple rating every forecast should beat (M35: the tracker
 * compares the model with the market and the naive baselines; the personas' records are on Build).
 */
function eloTile(rows: CurrentRow[]): TileSpec {
  const base = { id: 'elo', label: `${NAME} vs Elo`, tab: 'season' as const, modelId: HEADLINE }
  const m = rows.find((r) => r.model_id === HEADLINE)
  const elo = rows.find((r) => r.model_id === 'elo_v0')
  if (!m || !elo) return { ...base, value: '–', sub: 'no graded games yet' }
  const d = m.logLoss - elo.logLoss
  const value = Math.abs(d) < GAP_BAND ? 'Same as Elo' : d > 0 ? 'Behind Elo' : 'Ahead of Elo'
  return { ...base, value, sub: `${m.logLoss.toFixed(3)} against Elo's ${elo.logLoss.toFixed(3)}${Math.abs(d) < GAP_BAND ? ', within noise' : ''}` }
}

function calibrationTile(t: Tracker): TileSpec {
  const firsts = t.backtest.map((r) => r.first_season)
  const since = firsts.length ? `, since ${Math.min(...firsts)}` : ', all seasons'
  const base = { id: 'calibration', label: `${NAME} calibration${since}`, tab: 'calibration' as const, modelId: HEADLINE }
  const v = calibrationVerdict(t.reliability.filter((r) => r.model_id === HEADLINE), NAME)
  // what it said and the gap are in the Calibration tab's table
  const calls = `60–80% calls won ${Math.round(100 * v.won)}%`
  switch (v.kind) {
    case 'well': return { ...base, value: 'Well calibrated', sub: calls }
    case 'over': return { ...base, value: 'Overconfident', sub: calls }
    case 'under': return { ...base, value: 'Underconfident', sub: calls }
    default: return { ...base, value: 'Too few to judge', sub: 'not enough 60-80% calls' }
  }
}

/** Paper bets for the headline line: this season's live bets once they exist, otherwise the backfill. */
function betsTile(t: Tracker): TileSpec {
  const rows = t.ledger.filter((r) => r.model_id === HEADLINE && r.units != null)
  const row = rows.find((r) => r.kind === 'live') ?? rows[0]
  if (!row) return { id: 'bets', label: 'Paper bets', value: 'None yet', sub: 'no bets recorded', tab: 'bets' }
  const u = row.units!
  const record = `${row.wins}-${row.losses}${row.pushes ? `-${row.pushes}` : ''}`
  if (row.kind === 'live')
    return { id: 'bets', label: 'Paper bets', tab: 'bets', value: `${u >= 0 ? '+' : '−'}${Math.abs(u).toFixed(1)} units`, sub: `${record} on ${plural(row.bets, 'live bet')}` }
  // The backfill row spans every season since 2005: return per bet says more than a huge unit total.
  const roi = row.roi ?? (row.bets > 0 ? u / row.bets : 0)
  const firsts = (t.ledger_seasons ?? []).filter((r) => r.model_id === HEADLINE).map((r) => r.season)
  const since = firsts.length ? Math.min(...firsts) : null
  return {
    id: 'bets', label: 'Paper bets, backtest', tab: 'bets',
    value: `${roi >= 0 ? '+' : '−'}${(100 * Math.abs(roi)).toFixed(1)}% a bet`,
    modelId: HEADLINE,
    sub: `${NAME}: ${row.bets.toLocaleString('en-US')} bets${since ? ` since ${since}` : ''}`, // the record and "live bets start with the locks" are in the tab
  }
}
