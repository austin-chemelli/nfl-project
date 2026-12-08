import { Help } from '../../../components/Help'
import { Card, Section } from '../../../components/ui'
import type { Efficiency, RetroGame } from '../../../data/contract'
import { withCodes } from '../../../lib/teams'
import { fmtEff } from '../../../lib/format'
import { garbageLede } from '../helpers'
import { barFrac, isStyle } from './efficiency'

// ------------------------------------------------------------------------------------ efficiency
//
// One block per offense (Austin, 2026-12-08, option B of three mocks): for each stat, three short
// bars from the league average: this game, the offense's season, and what the defense usually
// allows. Right is better for the offense on every row, so the reader compares lengths.

// The offense's rows, in this order. The defense's side of each is the other team's `def_` row.
const METRICS = ['epa_play', 'success', 'epa_dropback', 'epa_rush', 'explosive', 'sack_rate', 'third_share', 'proe']

const shortLabel = (s: string) => s.replace(/^Explosive-play rate$/, 'Explosive plays')

export function EfficiencySection({ r }: { r: RetroGame }) {
  return (
    <Section
      title="Efficiency"
      help="Each offense in this game against its own season and against what the defense usually allows, from the league average. Garbage-time snaps count a quarter; hover a value for every snap in full."
    >
      {garbageLede(r) && <p className="mb-3 text-[15px]">{withCodes(garbageLede(r)!, [r.away, r.home])}</p>}
      <Card>
        <Block r={r} offense="away" />
        <Block r={r} offense="home" />
      </Card>
    </Section>
  )
}

type Bar = { label: string; value: number | null; color: string; opacity: number; strong?: boolean; title?: string }

/** fmtEff, with percentage points shortened to "pts" so the value column stays one line. */
const short = (v: number | null, unit: string) =>
  v != null && unit === 'pp' ? `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)} pts` : fmtEff(v, unit)

function Bars({ e, bars }: { e: Efficiency; bars: Bar[] }) {
  const fmt = (v: number | null) => short(v, e.unit)
  return (
    <div className="flex flex-col gap-1">
      {bars.map((b) => {
        const d = barFrac(e, b.value)
        return (
          <div key={b.label} className="grid grid-cols-[5.75rem_minmax(0,1fr)_4.5rem] items-center gap-2 text-[12px]" data-testid="eff-bar">
            <span className={`truncate ${b.strong ? 'font-medium text-ink' : 'text-ink-3'}`}>{b.label}</span>
            <span className="relative h-2.5" aria-hidden>
              <span className="absolute inset-0 rounded-sm bg-surface-2" />
              {d != null && (
                <span
                  className="absolute inset-y-0 rounded-sm"
                  style={{ left: `${50 + Math.min(0, d) * 50}%`, width: `max(2px, ${Math.abs(d) * 50}%)`, background: b.color, opacity: b.opacity }}
                />
              )}
              <span className="absolute -inset-y-0.5 left-1/2 w-px bg-[var(--text-muted)]" />
            </span>
            <span className={`tabular text-right ${b.strong ? 'font-semibold text-ink' : 'text-ink-3'}`} title={b.title}>{fmt(b.value)}</span>
          </div>
        )
      })}
    </div>
  )
}

function Block({ r, offense }: { r: RetroGame; offense: 'home' | 'away' }) {
  const defense = offense === 'home' ? 'away' : 'home'
  const offTeam = r[offense]
  const defTeam = r[defense]
  const offColor = `var(--team-${offense})`
  const defColor = `var(--team-${defense})`
  const offRows = r.teams[offense].efficiency
  const defRows = r.teams[defense].efficiency
  const rows = METRICS.flatMap((m) => {
    const e = offRows.find((x) => x.metric === `off_${m}`)
    return e ? [{ e, d: defRows.find((x) => x.metric === `def_${m}`) }] : []
  })
  return (
    <div className="mt-5 first:mt-0" data-testid={`eff-${offense}`}>
      <h4 className="mb-1 flex items-center gap-2 text-[13px] font-semibold">
        <span className="inline-block h-3 w-1 rounded-sm" style={{ background: offColor }} aria-hidden />
        When {offTeam} had the ball
      </h4>
      {/* the axis once per column: worse and better for the offense, from the league average */}
      <div className="mb-2 grid gap-x-8 sm:grid-cols-2" aria-hidden>
        {[0, 1].map((i) => (
          <div key={i} className={`grid-cols-[5.75rem_minmax(0,1fr)_4.5rem] gap-2 text-[11px] text-ink-3 ${i ? 'hidden sm:grid' : 'grid'}`}>
            <span />
            <span className="grid grid-cols-[1fr_auto_1fr]"><span>← worse</span><span>league avg</span><span className="text-right">better →</span></span>
            <span />
          </div>
        ))}
      </div>
      <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {rows.map(({ e, d }) => {
          const fmt = (v: number | null | undefined) => fmtEff(v, e.unit)
          const every = e.game_all != null && e.game_all !== e.game ? `; ${fmt(e.game_all)} counting every snap in full` : ''
          const how = isStyle(e.metric) ? 'A style measure: right is more passing, neither better nor worse.' : e.higher_is_better ? 'Higher is better for the offense.' : 'Lower is better for the offense, so the bars are flipped.'
          return (
            <div key={e.metric} data-testid="eff-row">
              <div className="mb-0.5 text-[13px] font-medium">
                <Help text={`${e.label}. ${how} League average ${fmt(e.league)}; most teams ${fmt(e.league_lo)} to ${fmt(e.league_hi)}.`}>{shortLabel(e.label)}</Help>
              </div>
              <Bars
                e={e}
                bars={[
                  { label: 'This game', value: e.game, color: offColor, opacity: 1, strong: true, title: `This game ${fmt(e.game)}${every}` },
                  { label: `${offTeam} usual`, value: e.season, color: offColor, opacity: 0.4, title: `${offTeam}'s season before this game (${e.season_games} games)` },
                  { label: `${defTeam} allows`, value: d?.season ?? null, color: defColor, opacity: 0.6, title: `What ${defTeam}'s defense allowed before this game (${d?.season_games ?? 0} games)` },
                ]}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}
