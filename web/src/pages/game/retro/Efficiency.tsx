import { Card, Section } from '../../../components/ui'
import type { Efficiency, RetroGame } from '../../../data/contract'
import { MatchupRangeRow, TipNote, TipRow, TipTitle, type MatchupRangeRowData } from '../../../charts'
import { withCodes } from '../../../lib/teams'
import { fmtEff } from '../../../lib/format'
import { garbageLede } from '../helpers'

// ------------------------------------------------------------------------------------ efficiency

// The offense's rows, in this order. The defense's side of each is the other team's `def_` row.
const METRICS = ['epa_play', 'success', 'epa_dropback', 'epa_rush', 'explosive', 'sack_rate', 'third_share', 'proe']

/** Pass rate over expected describes a style: more passing is neither better nor worse. */
const isStyle = (metric: string) => metric.endsWith('_proe')

/** Keeps the longest labels to two lines in the narrow label column on phones. */
const shortLabel = (s: string) => s.replace(/^Opponent /, 'Opp. ').replace(/ over expected$/, ' over exp.')

export function EfficiencySection({ r }: { r: RetroGame }) {
  return (
    <Section
      title="Efficiency"
      help="Each offense in this game (dot) against its own season and the defense's. The band is the league's middle 80%, the tick its average. Garbage-time snaps count a quarter; hover a row for every snap."
    >
      {garbageLede(r) && <p className="mb-3 text-[15px]">{withCodes(garbageLede(r)!, [r.away, r.home])}</p>}
      <Card>
        <Legend />
        <Block r={r} offense="away" />
        <Block r={r} offense="home" />
      </Card>
    </Section>
  )
}

function Legend() {
  const item = 'inline-flex items-center gap-1'
  return (
    <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
      <span className={item}><span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--text-secondary)]" /> This game</span>
      <span className={item}><span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-[var(--text-secondary)]" /> Offense, season</span>
      <span className={item}><span className="inline-block h-2 w-2 rotate-45 border-2 border-[var(--text-secondary)]" /> Defense allows, season</span>
      <span className={item}><span className="inline-block h-3 w-0.5 bg-[var(--text-muted)]" /> League average</span>
      <span className={item}><span className="inline-block h-2.5 w-5 rounded-sm bg-[var(--band-strong)]" /> Typical range</span>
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
  const rows: MatchupRangeRowData[] = []
  for (const m of METRICS) {
    const e = offRows.find((x) => x.metric === `off_${m}`)
    if (!e) continue
    const d: Efficiency | undefined = defRows.find((x) => x.metric === `def_${m}`)
    const fmt = (v: number | null | undefined) => fmtEff(v, e.unit)
    const style = isStyle(e.metric)
    rows.push({
      key: e.metric,
      label: shortLabel(e.label),
      game: e.game,
      season: e.season,
      allowed: d?.season ?? null,
      league: e.league,
      lo: e.league_lo,
      hi: e.league_hi,
      format: (v) => fmtEff(v, e.unit),
      tip: (
        <>
          <TipTitle note={style ? 'A style measure: more passing is neither better nor worse.' : e.higher_is_better ? 'Higher is better for the offense.' : 'Lower is better for the offense.'}>{e.label}, {offTeam} with the ball</TipTitle>
          <TipRow color={offColor} value={fmt(e.game)} label="this game" />
          {e.game_all != null && e.game_all !== e.game && <TipRow value={fmt(e.game_all)} label="this game, every snap in full" />}
          <TipRow color={offColor} value={fmt(e.season)} label={`${offTeam} usually (${e.season_games} games)`} />
          {d && <TipRow color={defColor} value={fmt(d.season)} label={`${defTeam} defense usually allows (${d.season_games} games)`} />}
          <TipNote>League average {fmt(e.league)}{e.league_lo != null && e.league_hi != null ? `; most teams ${fmt(e.league_lo)} to ${fmt(e.league_hi)}` : ''}.</TipNote>
        </>
      ),
    })
  }
  return (
    <div className="mt-3 first:mt-0" data-testid={`eff-${offense}`}>
      <h4 className="text-[12px] font-medium uppercase tracking-wide text-ink-3">When {offTeam} had the ball</h4>
      <MatchupRangeRow rows={rows} format={(v) => String(v)} offColor={offColor} defColor={defColor} labelWidth={150} />
    </div>
  )
}
