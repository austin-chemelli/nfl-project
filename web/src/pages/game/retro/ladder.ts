import type { DeservedFactor, RetroGame } from '../../../data/contract'
import { deservedValue, meterPct, swingRows } from '../helpers'

/** One row of the "How it adds up" waterfall. Values are points toward home (positive) or away. */
export type LadderStep = {
  id: string
  kind: 'step' | 'subtotal'
  label: string
  /** Rounded to 0.1 (final to 1), so the rows add up on the page. */
  value: number
  /** The running total before and after the step (equal on a subtotal). */
  from: number
  to: number
  /** Muted lines under the label. */
  lines: string[]
  /** The parts of a step made of several (the bounces). */
  parts?: { label: string; value: number }[]
}

export type Ladder = { steps: LadderStep[]; domain: number; plays: number; final: number; sentence: string | null }

const r1 = (x: number) => Math.round(x * 10) / 10

/** "ARI +2.7", or "even". */
export const stepText = (v: number, home: string, away: string) =>
  Math.abs(v) < 0.05 ? 'even' : `${v > 0 ? home : away} +${Math.abs(v).toFixed(1)}`

/** "PHI by 0.6", or "even". */
export const marginText = (v: number, home: string, away: string, digits = 1) =>
  Math.abs(v) < 0.05 ? 'even' : `${v > 0 ? home : away} by ${Math.abs(v).toFixed(digits)}`

function factorLines(f: DeservedFactor, r: RetroGame): string[] {
  const side = (team: string, detail: string | null | undefined, v: number | null) => `${team} ${detail ?? deservedValue(f, v)}`
  const lines = [side(r.away, f.away_detail, f.away), side(r.home, f.home_detail, f.home)]
  if (f.per_unit != null && f.factor === 'efficiency') lines.push(`${f.per_unit.toFixed(1)} points for each 1.0 EPA a play of difference`)
  else if (f.per_unit != null && f.factor === 'chances') lines.push(`${f.per_unit.toFixed(1)} points for each 100% of drives of difference`)
  return lines
}

/** The waterfall as data, or null when the record has no meter (before schema 8). */
export function buildLadder(r: RetroGame): Ladder | null {
  const d = r.deserved
  if (!d) return null
  const factors = d.factors.filter((f) => f.weighted)
  const vals = factors.map((f) => r1(f.pts ?? 0))
  const plays = r1(d.margin_home)
  // rounding each factor can leave the sum a tenth off the plays' margin the headline quotes: the largest step takes it
  const drift = r1(plays - vals.reduce((a, b) => a + b, 0))
  if (drift !== 0 && vals.length > 0) {
    const big = vals.reduce((bi, v, i) => (Math.abs(v) > Math.abs(vals[bi]) ? i : bi), 0)
    vals[big] = r1(vals[big] + drift)
  }

  const steps: LadderStep[] = []
  let total = 0
  const push = (s: Omit<LadderStep, 'from' | 'to'>) => {
    const from = total
    total = s.kind === 'step' ? r1(total + s.value) : total
    steps.push({ ...s, from, to: total })
  }
  factors.forEach((f, i) => push({ id: f.factor, kind: 'step', label: f.label, value: vals[i], lines: factorLines(f, r) }))
  push({ id: 'plays', kind: 'subtotal', label: 'The plays', value: plays, lines: [] })

  const parts = swingRows(r).pure.map((p) => ({ label: p.label, value: r1(p.value) })).filter((p) => p.value !== 0)
  const bounces = r1(parts.reduce((a, p) => a + p.value, 0))
  push({ id: 'bounces', kind: 'step', label: 'Bounces', value: bounces, lines: ['pure luck: fumble recoveries, kicks, returns'], parts })

  const final = r.result.margin
  const rest = r1(final - plays - bounces)
  push({ id: 'rest', kind: 'step', label: 'Everything else', value: rest, lines: ['red-zone finishing, timing, conversions, penalties, home field'] })
  push({ id: 'final', kind: 'subtotal', label: 'Final', value: final, lines: [] })

  const extent = Math.max(3, ...steps.flatMap((s) => [Math.abs(s.from), Math.abs(s.to)]))
  const sentence =
    d.k == null
      ? null
      : Math.abs(plays) < 0.05
        ? 'Teams that play even win about half the time.'
        : `Teams that out-play an opponent by ${Math.abs(plays).toFixed(1)} points win ${meterPct(1 / (1 + Math.exp(-d.k * Math.abs(d.margin_home))))}% of the time.`
  return { steps, domain: Math.ceil(extent), plays, final, sentence }
}
