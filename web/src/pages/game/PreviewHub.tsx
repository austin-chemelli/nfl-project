/**
 * The game's Preview, meant to stand on its own (Austin, 2026-11-12; plan game-preview-hub): "Who has the
 * edge" in full, where each team has the edge (both cards in full), the key news from the injury report and
 * the week's research, then the line and the tale of the tape side by side. Each section links to its tab for
 * the deeper view. A section hides when there is nothing for it yet. Every number is read from the JSON; this
 * file only picks and places.
 */
import type { ReactNode } from 'react'
import { useSetTab } from '../../components/Tabs'
import { EdgeCard } from '../../components/EdgeCard'
import { AttackColumn } from '../../components/HowTheyAttack'
import { BackupRow, ClaimCard } from '../../components/PlayerAnalysis'
import { sortBackups } from '../../lib/playerAnalysis'
import { Section } from '../../components/ui'
import type { Game, HealthStarter, Meta, Narrative } from '../../data/contract'
import { pct, spreadLabel } from '../../lib/format'
import { HEADLINE } from '../../lib/models'
import { dayOf, impactMarker, leanRows, QB_STATUS, sortMatchupNotes, sortNotes, tape } from './helpers'
import { LeanBars } from './LeanBars'
import { hasLine } from './TheLine'
import { disagrees } from './books'
import { Preview } from './Preview'
import { Lately } from './Lately'

function More({ tab, children }: { tab: string; children: ReactNode }) {
  const setTab = useSetTab()
  return (
    <button type="button" onClick={() => setTab(tab)} className="cursor-pointer whitespace-nowrap border-0 bg-transparent p-0 text-[13px] text-accent hover:underline">
      {children} →
    </button>
  )
}

function Card({ title, tab, more, children, testid }: { title: string; tab: string; more: string; children: ReactNode; testid: string }) {
  return (
    <section data-testid={testid} className="flex min-w-0 flex-col rounded-lg border border-line bg-surface-1 px-4 py-3">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="m-0 text-[15px] font-semibold">{title}</h3>
        <More tab={tab}>{more}</More>
      </div>
      {children}
    </section>
  )
}

const colorFor = (g: Game) => (team: string) => (team === g.home ? 'var(--team-home)' : team === g.away ? 'var(--team-away)' : 'var(--text-secondary)')

export function EdgeCardsSection({ g }: { g: Game }) {
  const sides = g.edge_cards ?? []
  if (sides.length === 0) return null
  return (
    <Section
      title="Where each team has the edge"
      help="The battles where one team's unit ranks well and the other's matching unit ranks poorly, and how often teams in that spot won when they won that battle."
      aside={<More tab="tendencies">Unit ranks and habits</More>}
    >
      {g.matchups?.lede && <p className="mb-4 mt-0 max-w-3xl text-[14px] text-ink">{g.matchups.lede}</p>}
      <p className="mb-4 mt-0 max-w-3xl text-[13px] text-ink-2" data-testid="edge-scored-note">
        The net of these edges is in the line (Offense); each situation on its own is shown, not scored.
      </p>
      <div className="flex flex-col gap-8" data-testid="edge-cards">
        {sides.map((s) => (
          <EdgeCard key={s.team} side={s} colorOf={colorFor(g)} />
        ))}
      </div>
    </Section>
  )
}

/**
 * M32: the players this matchup should help or hurt (only where 2016-2025 says the opponent's rank
 * moves the odds of a big or hard game). Replaces the
 * "Players to watch" list (Austin, 2026-12-08). Skill positions come first (the pipeline orders them).
 */
export function PlayersSection({ g }: { g: Game }) {
  const pa = g.player_analysis
  if (!pa) return null
  const sides = [
    { team: g.away, s: pa.away },
    { team: g.home, s: pa.home },
  ]
  const anyClaims = sides.some((x) => x.s.claims.length > 0)
  if (!anyClaims && !sides.some((x) => x.s.checked.length > 0)) return null
  return (
    <Section
      title="Players in this matchup"
      help="A claim names a player whose opponent ranks among the league's five most generous (or stingiest) units against his kind of player this season, measured against what each player usually does. In 2016-2025 that moved the odds of a big (or hard) game by about 4 to 6 in 100. A big game is half again his usual and 20 more yards (a quarterback 8 more expected points, a pass rusher one more pressure). Wide receivers and tight ends get none: a defense's record against them doesn't repeat, or doesn't move the odds enough."
    >
      <div className="flex flex-col gap-5" data-testid="players-section">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {sides.map(({ team, s }) => (
            <div key={team} className="min-w-0" data-testid={`players-${team}`}>
              <h4 className="m-0 mb-1.5 flex items-center gap-2 text-[14px] font-semibold">
                <span className="inline-block h-3 w-3 rounded-sm" style={{ background: colorFor(g)(team) }} />
                {team}
              </h4>
              {s.claims.length > 0 ? (
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {s.claims.map((c) => (
                    <ClaimCard key={`${c.gsis_id}-${c.kind}`} c={c} color={colorFor(g)(team)} />
                  ))}
                </ul>
              ) : (
                <p className="m-0 text-[13px] text-ink-3">
                  {s.checked.length > 0
                    ? `Nothing stands out for ${s.checked.map((x) => x.name).join(', ')}: past seasons don't support a claim here.`
                    : 'Too early in the season to say.'}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    </Section>
  )
}

/**
 * How they'll attack (M32.7): each defense's habits next to the receivers' styles. Austin
 * (2026-12-10): show the interesting ones even though they barely move outcomes, so the lede says so.
 */
export function HowTheyAttack({ g }: { g: Game }) {
  const a = g.player_analysis?.attack
  if (!a) return null
  return (
    <Section
      title="How they'll attack"
      help="What stands out about each defense this season (top or bottom five in the league): where opponents throw on it compared with what those offenses usually do, how often it blitzes or gets pressure, how many throws it contests, how much it gives up after the catch. Below it, where each top receiver's targets come from (share of his targets by area; ▲ marks an area the defense gives up more than usual, ▼ less, and the ringed cell is the receiver who lives there). Hover any row for the full sentence. These habits repeat from week to week, but in 2016-2025 pairing them with a receiver's style didn't change his targets or yards: this is how the game may look, not a forecast."
    >
      <p className="mb-3 mt-0 max-w-3xl text-[13px] text-ink-2">What each defense invites, and where each receiver gets the ball. Style, not a forecast.</p>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2" data-testid="how-they-attack">
        <AttackColumn side={a.away} color={colorFor(g)(g.away)} />
        <AttackColumn side={a.home} color={colorFor(g)(g.home)} />
      </div>
    </Section>
  )
}

const absenceWords = (s: HealthStarter, week: number): string | null => {
  if (s.reserve) {
    const what = s.status ?? 'reserve list'
    if (!s.eligible_week) return what
    return s.eligible_week > week ? `${what}, eligible Wk ${s.eligible_week}` : `${what}, could return`
  }
  if (s.status === 'Out' || s.status === 'Doubtful' || s.status === 'Questionable') return s.status.toLowerCase()
  if (s.doubt) return 'hurt in practice'
  return null
}

/**
 * Key absences (Austin, 2026-12-10): each team's key players (★ on the Health tab) who are out or in
 * doubt this week, ruled out first. Who plays instead and how much is lost are on the Health tab.
 */
export function KeyAbsences({ g }: { g: Game }) {
  const sides = [g.away, g.home].map((team) => {
    const h = team === g.home ? g.health?.home : g.health?.away
    const rows = (h?.starters ?? [])
      .filter((s) => s.key)
      .map((s) => ({ s, words: absenceWords(s, g.week) }))
      .filter((x): x is { s: HealthStarter; words: string } => x.words != null)
      .sort((a, b) => a.s.p_play - b.s.p_play)
    return { team, rows, known: h != null }
  })
  if (!sides.some((x) => x.known)) return null
  return (
    <Section
      title="Key absences"
      help="Each team's key players (the top of their position league-wide, or a contract or draft star) who are out, on a reserve list, or in doubt for this game. Who plays instead, and how much each room loses, is on the Health tab."
      aside={<More tab="health">Health</More>}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2" data-testid="key-absences">
        {sides.map(({ team, rows, known }) => (
          <div key={team} className="min-w-0" data-testid={`absences-${team}`}>
            <h4 className="m-0 mb-1.5 flex items-center gap-2 text-[14px] font-semibold">
              <span className="inline-block h-3 w-3 rounded-sm" style={{ background: colorFor(g)(team) }} />
              {team}
            </h4>
            {rows.length > 0 ? (
              <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                {rows.map(({ s, words }) => (
                  <li key={s.slot} className="rounded-full border border-line px-2 py-0.5 text-[12.5px]" style={{ borderColor: s.p_play === 0 ? 'var(--critical)' : 'var(--warning)' }}>
                    <b>{s.player}</b>
                    <span className="text-ink-2"> {s.slot.replace(/\d$/, '')} · {words}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-[13px] text-ink-3">{known ? 'Every key player is available.' : 'No health read for this game yet.'}</p>
            )}
          </div>
        ))}
      </div>
    </Section>
  )
}

/** The game's Health tab: everyone stepping in for a full-strength starter who is out (M32). */
export function StepsInSection({ g }: { g: Game }) {
  const pa = g.player_analysis
  const sides = pa ? [{ team: g.away, s: pa.away }, { team: g.home, s: pa.home }].filter((x) => x.s.backups.length > 0) : []
  if (sides.length === 0) return null
  return (
    <Section title="Who steps in" help="For each full-strength starter who is out, the man the depth chart and the report have playing instead: his own record at the position's measure since last season against the starter's, and our read of the drop. A thin record is pulled toward how players from his draft round did in their first starts, 2013-2025. Linemen, linebackers and the secondary have no per-player measure we trust; their rows give the room's rank instead.">
      <ul className="m-0 list-none p-0" data-testid="health-backups">
        {sides.flatMap(({ team, s }) => sortBackups(s.backups).map((b) => <BackupRow key={`${team}-${b.slot}`} b={b} color={colorFor(g)(team)} team={team} />))}
      </ul>
    </Section>
  )
}

const firstSentences = (t: string, n: number) => (t.match(new RegExp(`^(?:.*?[.!?](?:\\s|$)){1,${n}}`))?.[0] ?? t).trim()

const NOTES_PER_TEAM = 2

function TeamNews({ g, team, t }: { g: Game; team: string; t: Narrative['home'] | null }) {
  const notes = t ? sortNotes(t.notes).filter((n) => n.impact !== 0).slice(0, NOTES_PER_TEAM) : []
  const qbFlag = t && t.qb_status > 0 ? `${t.qb_name ?? 'QB'}: ${QB_STATUS[t.qb_status] ?? t.qb_status}` : null
  return (
    <div data-testid={`news-${team}`} className="min-w-0">
      <h4 className="m-0 mb-1.5 flex items-center gap-2 text-[14px] font-semibold">
        <span className="inline-block h-3 w-3 rounded-sm" style={{ background: colorFor(g)(team) }} />
        {team}
      </h4>
      {qbFlag && <p className="m-0 mb-1 text-[13px] font-medium text-[var(--warning)]">{qbFlag}</p>}
      {!qbFlag && notes.length === 0 && <p className="m-0 text-[12.5px] text-ink-3">No notes this week.</p>}
      {notes.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {notes.map((n) => {
            const m = impactMarker(n.impact)
            return (
              <li key={n.text} className="text-[13px] leading-snug">
                <span aria-label={m.words} className="mr-1 whitespace-nowrap font-medium" style={{ color: n.impact > 0 ? 'var(--good)' : 'var(--critical)' }}>
                  {m.arrows}
                </span>
                {n.text}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export function NewsSection({ g }: { g: Game }) {
  const n = g.narrative
  if (!n && g.injuries.length === 0) return null
  const top = n ? sortMatchupNotes(n.matchup_notes)[0] : null
  return (
    <Section
      title="Key news"
      help="The notes from this week's research that matter most for each team (▲ helps, ▼ hurts). Absences are under Key absences and the full report on the Health tab; the week's research, with every source, on the News tab."
      aside={<span className="flex gap-3"><More tab="health">Health</More><More tab="news">News and sources</More></span>}
    >
      <div data-testid="teaser-news" className="flex flex-col gap-3">
        {n?.consensus_narrative && <p className="m-0 max-w-3xl text-[14px]">{firstSentences(n.consensus_narrative, 2)}</p>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TeamNews g={g} team={g.away} t={n?.away ?? null} />
          <TeamNews g={g} team={g.home} t={n?.home ?? null} />
        </div>
        {top && (
          <p className="m-0 max-w-3xl border-l-[3px] border-line pl-3 text-[13px] text-ink-2">
            <span className="font-medium text-ink">The most-cited matchup:</span> {top.text}
          </p>
        )}
        {n && <p className="m-0 text-[11.5px] text-ink-3">From research as of {dayOf(n.known_as_of)}. It never feeds the probabilities.</p>}
      </div>
    </Section>
  )
}

/**
 * One number's move as a strip: a hollow dot where it was first seen, a filled dot where it is now, an arrow
 * between, each labelled. Unchanged is one dot. The strip spans the two values plus a point either side.
 */
function MoveRow({ label, from, to, fmt, color, testid }: { label: string; from: number; to: number; fmt: (v: number) => string; color: string; testid: string }) {
  const lo = Math.min(from, to) - 1
  const hi = Math.max(from, to) + 1
  const at = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`
  const moved = from !== to
  return (
    <div data-testid={testid} data-moved={moved ? 'yes' : 'no'} className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-3">
      <span className="text-[12px] text-ink-2">{label}</span>
      <div className="relative h-11" role="img" aria-label={moved ? `${label}: ${fmt(from)} when first seen, ${fmt(to)} now` : `${label}: ${fmt(to)}, unchanged`}>
        <span className="absolute left-0 right-0 top-[21px] h-[2px] rounded" style={{ background: 'var(--band)' }} />
        {moved && (
          <span
            className="absolute top-[21px] h-[2px]"
            style={{ left: at(Math.min(from, to)), width: `calc(${at(Math.max(from, to))} - ${at(Math.min(from, to))})`, background: color, opacity: 0.6 }}
          />
        )}
        {moved && (
          <>
            <span className="absolute top-[16px] h-3 w-3 -translate-x-1/2 rounded-full border-2 bg-surface-1" style={{ left: at(from), borderColor: 'var(--text-muted)' }} />
            <span className="tabular absolute top-[30px] -translate-x-1/2 whitespace-nowrap text-[11px] text-ink-3" style={{ left: at(from) }}>
              {fmt(from)}
            </span>
          </>
        )}
        <span className="absolute top-[15px] h-[14px] w-[14px] -translate-x-1/2 rounded-full" style={{ left: at(to), background: color }} />
        <span className="tabular absolute top-0 -translate-x-1/2 whitespace-nowrap text-[12.5px] font-semibold" style={{ left: at(to) }}>
          {fmt(to)}
        </span>
      </div>
    </div>
  )
}

export function LineTeaser({ g }: { g: Game }) {
  if (!hasLine(g)) return null
  const h = g.market_history
  const first = h[0]
  const last = h[h.length - 1]
  const favColor = (s: number | null) => (s == null || Math.abs(s) < 0.25 ? 'var(--text-secondary)' : s > 0 ? 'var(--team-home)' : 'var(--team-away)')
  const spreadMoved = first.spread_home !== last.spread_home
  const totalMoved = first.total !== last.total
  return (
    <Card title="The line" tab="line" more="Movement and every book" testid="teaser-line">
      <div className="flex flex-col gap-1">
        {first.spread_home != null && last.spread_home != null && (
          <MoveRow label="Spread" from={first.spread_home} to={last.spread_home} fmt={(v) => spreadLabel(v, g.home, g.away)} color={favColor(last.spread_home)} testid="move-spread" />
        )}
        {first.total != null && last.total != null && <MoveRow label="Total" from={first.total} to={last.total} fmt={(v) => String(v)} color="var(--text-secondary)" testid="move-total" />}
      </div>
      <p className="m-0 mt-2 text-[12.5px] text-ink-2">
        {spreadMoved || totalMoved ? `Moved since first seen ${dayOf(first.ts)}` : `Unchanged since first seen ${dayOf(first.ts)}`}
        {' · '}
        {disagrees(g.books) ? <span className="text-[var(--warning)]">the books disagree</span> : last.n_books != null ? `${last.n_books} books agree` : ''}
      </p>
    </Card>
  )
}

const TOP_GAPS = 4

export function TapeTeaser({ g, meta }: { g: Game; meta: Meta }) {
  const rows = tape(g.features, meta)
    .flatMap((t) => t.groups.flatMap((x) => x.rows))
    .filter((r) => r.band)
    .map((r) => ({ r, gap: Math.abs(r.band!.homeV - r.band!.awayV) / (r.band!.q3 - r.band!.q1) }))
    .sort((a, b) => b.gap - a.gap)
    .slice(0, TOP_GAPS)
  if (rows.length === 0) return null
  return (
    <Card title="Tale of the tape" tab="details" more="Every stat" testid="teaser-tape">
      <p className="mb-1 mt-0 text-[12.5px] text-ink-2">Where the two teams sit furthest apart (bold is better):</p>
      <ul className="m-0 list-none p-0 text-[13px]">
        {rows.map(({ r }) => {
          const b = r.band!
          const homeBetter = b.flip ? b.homeV < b.awayV : b.homeV > b.awayV
          return (
            <li key={r.feature} data-testid={`gap-${r.feature}`} className="flex items-baseline justify-between gap-3 border-b border-line py-1">
              <span className="min-w-0 truncate" title={r.help}>
                {r.label}
              </span>
              <span className="tabular shrink-0 text-ink-2">
                <span className={!homeBetter ? 'font-semibold text-ink' : ''}>
                  {g.away} {r.away}
                </span>
                {' · '}
                <span className={homeBetter ? 'font-semibold text-ink' : ''}>
                  {g.home} {r.home}
                </span>
              </span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

const MODEL_ROWS = 4

/**
 * The model at a glance (Austin, 2026-12-11): its pick against the market and the few groups that push
 * it most. Every group, with the features inside each, is on the model's tab.
 */
export function ModelTeaser({ g, meta }: { g: Game; meta: Meta }) {
  const m = g.models[HEADLINE]
  const rows = leanRows(g, meta, HEADLINE)
  if (m?.p_home == null || rows.length === 0) return null
  const team = m.p_home >= 0.5 ? g.home : g.away
  const p = m.p_home >= 0.5 ? m.p_home : 1 - m.p_home
  const mkt = g.market?.p_home ?? null
  const gap = mkt == null ? null : 100 * (m.p_home - mkt)
  return (
    <Section
      title="The model's read"
      help="The model's pick and the parts of the game that move it most, using the model's own weights. The bars above price each part by history alone, so the numbers differ."
      aside={<More tab="approaches">Every group and its features</More>}
    >
      <p className="mb-3 mt-0 max-w-3xl text-[14px] text-ink" data-testid="model-teaser">
        The model gives <b>{team} {pct(p)}</b> to win
        {gap != null && (Math.abs(gap) < 1 ? ', about where the market is' : `, ${Math.abs(gap).toFixed(0)} points more on ${gap > 0 ? g.home : g.away} than the market`)}
        . What moves it most:
      </p>
      <LeanBars rows={rows} home={g.home} away={g.away} openable={false} limit={MODEL_ROWS} testid="model-teaser-bars" />
    </Section>
  )
}

export function PreviewHub({ g, meta }: { g: Game; meta: Meta }) {
  const line = hasLine(g)
  return (
    <div className="flex flex-col gap-10" data-testid="preview-hub">
      <Preview g={g} meta={meta} />
      <ModelTeaser g={g} meta={meta} />
      <Lately g={g} />
      <EdgeCardsSection g={g} />
      <PlayersSection g={g} />
      <HowTheyAttack g={g} />
      <KeyAbsences g={g} />
      <NewsSection g={g} />
      <div className={`grid grid-cols-1 gap-4 ${line ? 'md:grid-cols-2' : ''}`}>
        <LineTeaser g={g} />
        <TapeTeaser g={g} meta={meta} />
      </div>
    </div>
  )
}
