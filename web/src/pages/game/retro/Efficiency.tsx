import { useState } from 'react'
import { Card, Section, Segmented } from '../../../components/ui'
import type { Efficiency, RetroGame, TeamRetro } from '../../../data/contract'
import { RangeRow, TipNote, TipRow, TipTitle, type RangeRowData } from '../../../charts'
import { withCodes } from '../../../lib/teams'
import { fmtEff } from '../../../lib/format'
import { garbageLede } from '../helpers'

// ------------------------------------------------------------------------------------ efficiency

type Verdict = 'better' | 'worse' | 'same' | 'neutral'
// Pass rate over expected describes a style: more passing is neither better nor worse.
const isStyle = (e: Efficiency) => e.metric.endsWith('_proe')
function verdict(e: Efficiency): Verdict {
  if (isStyle(e)) return 'neutral'
  if (e.game == null || e.season == null || e.game === e.season) return 'same'
  return (e.game > e.season) === e.higher_is_better ? 'better' : 'worse'
}

const VERDICT_TEXT: Record<Verdict, string> = { better: 'Better than the season level.', worse: 'Worse than the season level.', same: 'Same as the season level.', neutral: 'A style measure: more passing is neither better nor worse.' }

export function EfficiencySection({ r }: { r: RetroGame }) {
  const [side, setSide] = useState<'away' | 'home'>(r.result.margin > 0 ? 'home' : 'away')
  const t = r.teams[side]
  return (
    <Section
      title="Efficiency"
      help="Each unit in this game (dot) against its season so far. The band is the league's middle 80%, the tick its average. Garbage-time snaps count a quarter everywhere, as in the meter; hover a row for every snap in full."
    >
      {garbageLede(r) && <p className="mb-3 text-[15px]">{withCodes(garbageLede(r)!, [r.away, r.home])}</p>}
      <div className="mb-3">
        <Segmented
          label="Team"
          value={side}
          onChange={setSide}
          options={[{ value: 'away', label: r.away }, { value: 'home', label: r.home }]}
        />
      </div>
      <Card>
        <RangeLegend />
        <TeamEfficiency key={side} t={t} />
      </Card>
    </Section>
  )
}

const UNIT_ORDER = ['epa', 'pct', 'pp']

/** Keeps the longest labels to two lines in the narrow label column on phones. */
const shortLabel = (s: string) => s.replace(/^Opponent /, 'Opp. ').replace(/ over expected$/, ' over exp.')

/** A change vs the season level: EPA as is, rates in percentage points. */
function effDelta(d: number, unit: string): string {
  const sign = d < 0 ? '−' : '+'
  if (unit === 'epa') return `${sign}${Math.abs(d).toFixed(2)}`
  if (unit === 'pct') return `${sign}${(100 * Math.abs(d)).toFixed(1)} pts`
  return `${sign}${Math.abs(d).toFixed(1)} pts`
}

function RangeLegend() {
  const item = 'inline-flex items-center gap-1'
  return (
    <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
      <span className={item}><span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-[var(--text-secondary)]" /> Season to date</span>
      <span className={item}><span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--good)]" /> This game, better</span>
      <span className={item}><span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--critical)]" /> worse</span>
      <span className={item}><span className="inline-block h-3 w-0.5 bg-[var(--text-muted)]" /> League average</span>
      <span className={item}><span className="inline-block h-2.5 w-5 rounded-sm bg-[var(--band-strong)]" /> Typical range</span>
    </div>
  )
}

function TeamEfficiency({ t }: { t: TeamRetro }) {
  return (
    <>
      {(['off', 'def'] as const).map((side) => {
        const effs = t.efficiency.filter((e) => e.unit_side === side)
        const rank = (u: string) => (UNIT_ORDER.includes(u) ? UNIT_ORDER.indexOf(u) : UNIT_ORDER.length)
        const units = [...new Set(effs.map((e) => e.unit))].sort((a, b) => rank(a) - rank(b))
        return (
          <div key={side} className="mt-3 first:mt-0">
            <h4 className="text-[12px] font-medium uppercase tracking-wide text-ink-3">
              {t.team} {side === 'off' ? 'offense' : 'defense'}
            </h4>
            {units.map((u) => {
              const rows: RangeRowData[] = effs.filter((e) => e.unit === u).map((e) => {
                const v = verdict(e)
                return {
                  key: e.metric,
                  label: shortLabel(e.label),
                  game: e.game,
                  season: e.season,
                  league: e.league,
                  lo: e.league_lo,
                  hi: e.league_hi,
                  verdict: v,
                  tip: (
                    <>
                      <TipTitle note={VERDICT_TEXT[v]}>{e.label}</TipTitle>
                      <TipRow color={v === 'better' ? 'var(--good)' : v === 'worse' ? 'var(--critical)' : undefined} value={fmtEff(e.game, u)} label="this game" />
                      {e.game_all != null && e.game_all !== e.game && <TipRow value={fmtEff(e.game_all, u)} label="this game, every snap in full" />}
                      <TipRow color="var(--text-secondary)" value={fmtEff(e.season, u)} label={`season to date (${e.season_games} games)`} />
                      <TipNote>League average {fmtEff(e.league, u)}{e.league_lo != null && e.league_hi != null ? `; most teams ${fmtEff(e.league_lo, u)} to ${fmtEff(e.league_hi, u)}` : ''}.</TipNote>
                    </>
                  ),
                }
              })
              return <RangeRow key={u} rows={rows} format={(x) => fmtEff(x, u)} formatDelta={(d) => effDelta(d, u)} legend={false} labelWidth={150} />
            })}
          </div>
        )
      })}
    </>
  )
}
