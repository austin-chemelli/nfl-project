/**
 * How each starting point (a persona) has done, from the tracker file (M35). The personas are still
 * locked, graded and published; the site shows their records here, on Build, beside the model's.
 */
import type { Tracker } from '../../data/contract'

export type LineRecord = {
  /** this season so far: games graded, and the running log loss at the latest week */
  season: { games: number; logLoss: number; live: number } | null
  /** every decided game since the backtest's first season: log loss gap to the market (plus = worse) with its 90% range */
  backtest: { logLoss: number; gap: number; lo: number | null; hi: number | null; first: number; last: number } | null
  /** strong calls at live locks: right of decided */
  strong: { n: number; right: number; decided: number } | null
  /** paper bets in the backtest: return per bet */
  bets: { roi: number; bets: number } | null
}

/** One line's record: the same rows the tracker draws, read for any model id. */
export function lineRecord(t: Tracker, id: string): LineRecord {
  const rows = t.current_season.filter((r) => r.model_id === id)
  const last = rows.reduce<(typeof rows)[number] | null>((a, r) => (a == null || r.week > a.week ? r : a), null)
  const season = last
    ? { games: rows.reduce((a, r) => a + r.n, 0), logLoss: last.cum_log_loss, live: rows.reduce((a, r) => a + (r.n_live ?? 0), 0) }
    : null
  const b = t.backtest.find((r) => r.model_id === id && r.d_vs_market != null)
  const backtest = b
    ? { logLoss: b.log_loss, gap: b.d_vs_market!, lo: b.d_lo ?? null, hi: b.d_hi ?? null, first: b.first_season, last: b.last_season }
    : null
  const s = t.strong_calls?.record.find((r) => r.model_id === id && r.n > 0)
  const strong = s ? { n: s.n, right: s.right, decided: s.decided } : null
  const l = t.ledger.find((r) => r.model_id === id && r.kind === 'backfill' && r.roi != null)
  const bets = l ? { roi: l.roi!, bets: l.bets } : null
  return { season, backtest, strong, bets }
}

/** "0.012 behind the market" / "level with the market" from a log loss gap (plus = worse). */
export function gapText(d: number): string {
  if (Math.abs(d) < 0.0005) return 'level with the market'
  return `${Math.abs(d).toFixed(3)} ${d > 0 ? 'behind' : 'ahead of'} the market`
}

/** The 90% range of a gap in words: "0.015 to 0.025 behind", or signed when it crosses zero (plus = behind). */
export function rangeText(lo: number, hi: number): string {
  if (lo > 0) return `90% range ${lo.toFixed(3)} to ${hi.toFixed(3)} behind`
  if (hi < 0) return `90% range ${Math.abs(hi).toFixed(3)} to ${Math.abs(lo).toFixed(3)} ahead`
  const s = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(3)}`
  return `90% range ${s(lo)} to ${s(hi)}, crossing level`
}
