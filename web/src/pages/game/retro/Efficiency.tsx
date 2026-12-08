import { Help } from '../../../components/Help'
import { Card, Section } from '../../../components/ui'
import type { Efficiency, RetroGame } from '../../../data/contract'
import { withCodes } from '../../../lib/teams'
import { fmtEff } from '../../../lib/format'
import { garbageLede } from '../helpers'
import { compare, isStyle, trackPos, type Compare } from './efficiency'

// ------------------------------------------------------------------------------------ efficiency
//
// One table per offense (Austin, 2026-12-08: everything from both sides visible, marks you don't
// have to decode). Each row: the game's value, where it sits in the league (right is always better
// for the offense), then two plain comparisons: against the offense's own season and against what
// the defense usually allows, each in the color of the team the game favored.

// The offense's rows, in this order. The defense's side of each is the other team's `def_` row.
const METRICS = ['epa_play', 'success', 'epa_dropback', 'epa_rush', 'explosive', 'sack_rate', 'third_share', 'proe']


const shortLabel = (s: string) => s.replace(/ over expected$/, ' over exp.').replace(/^Explosive-play rate$/, 'Explosive plays')

export function EfficiencySection({ r }: { r: RetroGame }) {
  return (
    <Section
      title="Efficiency"
      help="Each offense in this game against its own season and against what the defense usually allows. Garbage-time snaps count a quarter; hover a value for every snap in full."
    >
      {garbageLede(r) && <p className="mb-3 text-[15px]">{withCodes(garbageLede(r)!, [r.away, r.home])}</p>}
      <Card>
        <Block r={r} offense="away" />
        <Block r={r} offense="home" />
        <p className="mt-3 text-[12px] text-ink-3">
          Bar: the league (shaded where most teams sit, tick at average); right is better for the offense. Shading shows which team the game favored.
        </p>
      </Card>
    </Section>
  )
}

function Chip({ c, offColor, defColor }: { c: Compare | null; offColor: string; defColor: string }) {
  if (!c) return <span className="text-ink-3">–</span>
  const color = c.favors === 'off' ? offColor : c.favors === 'def' ? defColor : null
  // a tint in the favored team's color, as the phase table marks a phase's winner
  return (
    <span
      title={c.title}
      data-favors={c.favors ?? undefined}
      className={`tabular inline-block whitespace-nowrap rounded px-1.5 py-px ${color ? 'font-medium text-ink' : 'text-ink-3'}`}
      style={color ? { background: `color-mix(in srgb, ${color} 28%, transparent)` } : undefined}
    >
      {c.text}
    </span>
  )
}

function Track({ e }: { e: Efficiency }) {
  const g = trackPos(e, e.game)
  const avg = trackPos(e, e.league)
  if (g == null) return null
  return (
    <div className="relative h-2.5 w-full rounded-full bg-surface-2" aria-hidden>
      <div className="absolute inset-y-0 rounded-full bg-[var(--band-strong)]" style={{ left: '20%', width: '60%' }} />
      {avg != null && <div className="absolute -inset-y-0.5 w-0.5 bg-[var(--text-muted)]" style={{ left: `${100 * avg}%` }} />}
      <div className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--surface-1)] bg-ink" style={{ left: `${100 * g}%` }} />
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
  // a grid, not a table: on a phone the two comparisons wrap under the stat with their own labels
  const cols = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 sm:grid-cols-[minmax(0,24%)_minmax(0,11%)_minmax(0,22%)_minmax(0,1fr)_minmax(0,1fr)]'
  const head = 'text-[11px] font-medium uppercase tracking-wide text-ink-3'
  return (
    <div className="mt-4 first:mt-0" data-testid={`eff-${offense}`}>
      <h4 className="mb-1 flex items-center gap-2 text-[13px] font-semibold">
        <span className="inline-block h-3 w-1 rounded-sm" style={{ background: offColor }} aria-hidden />
        When {offTeam} had the ball
      </h4>
      <div className={`${cols} hidden pb-1 sm:grid`} aria-hidden>
        <span className={head}>Stat</span>
        <span className={head}>Game</span>
        <span className={head}>League</span>
        <span className={head}>vs {offTeam} usual</span>
        <span className={head}>vs {defTeam} allows</span>
      </div>
      {rows.map(({ e, d }) => {
        const fmt = (v: number | null | undefined) => fmtEff(v, e.unit)
        const vsOff = compare(e, e.season, `${offTeam} usually (${e.season_games} games)`)
        const vsDef = compare(e, d?.season, `${defTeam} defense usually allows (${d?.season_games ?? 0} games)`)
        const every = e.game_all != null && e.game_all !== e.game ? `; ${fmt(e.game_all)} counting every snap in full` : ''
        return (
          <div key={e.metric} className={`${cols} gap-y-1 border-t border-line py-1.5 text-[13px]`} data-testid="eff-row">
            <span className="min-w-0">
              <Help text={`${e.label}. ${isStyle(e.metric) ? 'A style measure: more passing is neither better nor worse.' : e.higher_is_better ? 'Higher is better for the offense.' : 'Lower is better for the offense.'} League average ${fmt(e.league)}.`}>{shortLabel(e.label)}</Help>
            </span>
            <span className="tabular whitespace-nowrap text-right font-semibold sm:text-left" title={`This game ${fmt(e.game)}${every}`}>{fmt(e.game)}</span>
            <span className="hidden pr-2 sm:block"><Track e={e} /></span>
            <span className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1 sm:contents">
              <span className="whitespace-nowrap"><span className="mr-1 text-[11px] text-ink-3 sm:hidden">vs {offTeam} usual</span><Chip c={vsOff} offColor={offColor} defColor={defColor} /></span>
              <span className="whitespace-nowrap"><span className="mr-1 text-[11px] text-ink-3 sm:hidden">vs {defTeam} allows</span><Chip c={vsDef} offColor={offColor} defColor={defColor} /></span>
            </span>
          </div>
        )
      })}
    </div>
  )
}
