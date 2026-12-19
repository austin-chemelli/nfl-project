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
import { SplitNotes } from '../../components/SplitNotes'
import { gameSplits, notesFor } from '../../lib/statSplits'
import type { Game, HealthStarter, Meta, Narrative, NewItem } from '../../data/contract'
import { fmtUnit, spreadLabel } from '../../lib/format'
import { MatchupBand } from '../../charts/MatchupBand'
import { dayOf, doubtNote, outsideModel, type LiveBar, firstSentences, impactMarker, QB_STATUS, sortMatchupNotes, sortNotes, tape } from './helpers'
import { hasLine } from './TheLine'
import { disagrees } from './books'
import { Preview } from './Preview'
import { HEADLINE } from '../../lib/models'
import { Lately } from './Lately'
import { LastFour } from './LastFour'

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
      {/* no "biggest mismatch" sentence: the cards below show the same ranks (Austin, 2026-12-11) */}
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
 * doubt this week, ruled out first. Who plays instead and how much is lost are on the Health tab. The
 * injury news lives here, not under Key news (Austin, 2026-12-11): a player in doubt carries the
 * research's note on him when there is one.
 */
export function KeyAbsences({ g }: { g: Game }) {
  const sides = [g.away, g.home].map((team) => {
    const h = team === g.home ? g.health?.home : g.health?.away
    const t = team === g.home ? g.narrative?.home : g.narrative?.away
    const rows = (h?.starters ?? [])
      .filter((s) => s.key)
      .map((s) => ({ s, words: absenceWords(s, g.week) }))
      .filter((x): x is { s: HealthStarter; words: string } => x.words != null)
      .sort((a, b) => a.s.p_play - b.s.p_play)
    const notes = rows.map(({ s }) => ({ s, note: doubtNote(t, s) })).filter((x): x is { s: HealthStarter; note: string } => x.note != null)
    // M37: who got the ball when a key receiver or back listed here sat before
    const ids = new Set(rows.map(({ s }) => s.gsis_id))
    const usage = gameSplits(g).filter(({ s }) => s.kind === 'usage' && s.team === team && s.player_id != null && ids.has(s.player_id))
    return { team, rows, notes, usage, known: h != null }
  })
  if (!sides.some((x) => x.known)) return null
  return (
    <Section
      title="Key absences"
      help="Each team's key players (the top of their position league-wide, or a contract or draft star) who are out, on a reserve list, or in doubt for this game. Who plays instead, and how much each room loses, is on the Health tab."
      aside={<More tab="health">Health</More>}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2" data-testid="key-absences">
        {sides.map(({ team, rows, notes, usage, known }) => (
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
            {notes.length > 0 && (
              <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0" data-testid={`absence-notes-${team}`}>
                {notes.map(({ s, note }) => (
                  <li key={s.slot} className="text-[12.5px] leading-snug text-ink-2">{note}</li>
                ))}
              </ul>
            )}
            <SplitNotes notes={usage} testid={`absence-usage-${team}`} />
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

const NOTES_PER_TEAM = 3

/** One team's news, injuries left out (Austin, 2026-12-11): those are Key absences' job, so this is
 * form, scheme, coaching and the rest. The QB flag stays only when Key absences doesn't list him. */
function TeamNews({ g, team, t }: { g: Game; team: string; t: Narrative['home'] | null }) {
  const notes = t ? sortNotes(t.notes).filter((n) => n.impact !== 0 && n.kind !== 'injury').slice(0, NOTES_PER_TEAM) : []
  const qbFlag = t && t.qb_status > 0 && !qbListed(g, team) ? `${t.qb_name ?? 'QB'}: ${QB_STATUS[t.qb_status] ?? t.qb_status}` : null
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

const NEW_ITEMS = 4

/** A starter at quarterback Key absences already lists (so the news needn't flag him again). */
function qbListed(g: Game, team: string): boolean {
  const h = team === g.home ? g.health?.home : g.health?.away
  return (h?.starters ?? []).some((s) => s.key && s.slot.startsWith('QB') && absenceWords(s, g.week) != null)
}

/** A v4 record's headline (M38): the few things new this week across both teams, most important
 * first, each one line, with why it matters only when that isn't obvious. The amber flag is kept for
 * a backup quarterback the list and Key absences don't already name. */
function WhatsNew({ g, items }: { g: Game; items: NewItem[] }) {
  const n = g.narrative
  const color = colorFor(g)
  const flags = n
    ? [n.away, n.home].filter((t) => t.qb_status >= 2 && !t.qb_unconfirmed && !qbListed(g, t.team) && !items.some((i) => i.kind === 'qb' && i.team === t.team))
    : []
  return (
    <div data-testid="whats-new" className="flex flex-col gap-2">
      {flags.map((t) => (
        <p key={t.team} className="m-0 text-[13px] font-medium text-[var(--warning)]">
          {t.team} {t.qb_name ?? 'QB'}: backup expected to start
        </p>
      ))}
      {items.length === 0 ? (
        <p className="m-0 text-[13px] text-ink-3">Nothing new beyond the injury report this week.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {items.slice(0, NEW_ITEMS).map((i) => {
            const m = impactMarker(i.impact)
            return (
              <li key={i.text} className="grid grid-cols-[1.5rem_3rem_minmax(0,1fr)] items-baseline gap-x-1 text-[13.5px] leading-snug">
                <span aria-label={m.words} className="whitespace-nowrap font-medium" style={{ color: i.impact > 0 ? 'var(--good)' : i.impact < 0 ? 'var(--critical)' : 'var(--text-muted)' }}>
                  {i.impact === 0 ? '•' : m.arrows}
                </span>
                <span className="flex items-center gap-1.5 text-[12.5px] font-semibold">
                  {i.team && <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: color(i.team) }} />}
                  {i.team ?? 'Game'}
                </span>
                <span>
                  {i.text}
                  {i.why && <span className="mt-0.5 block text-[12.5px] text-ink-3">{i.why}</span>}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** "51% of bets on GB", "media warmer on GB", "more hype around CAR": a reading the model doesn't weigh, in a few words. */
const outsideWords = (b: LiveBar): string => {
  if (b.feature === 'narrative.public_bet_pct_home') return `${b.text?.replace(/^(\d+%) on/, '$1 of bets on')}`
  if (b.feature === 'narrative.sentiment') return b.toward ? `media warmer on ${b.toward}` : 'media mood even'
  if (b.feature === 'narrative.hype') return b.toward ? `more hype around ${b.toward}` : 'hype even'
  return `${b.label.toLowerCase()}: ${b.text}`
}

export function NewsSection({ g, meta }: { g: Game; meta: Meta }) {
  const n = g.narrative
  if (!n && g.injuries.length === 0) return null
  // public bets, sentiment, hype: one line, marked as outside the model (Austin, 2026-12-11)
  const outside = outsideModel(g, meta, HEADLINE).filter((b) => b.feature !== 'market.line_move_pts') // the line tab has the move
  const top = n ? sortMatchupNotes(n.matchup_notes)[0] : null
  return (
    <Section
      title="Key news"
      help="What is new this week for either team, most important first (▲ helps, ▼ hurts the team named): a change at quarterback, a starter out or back, a coaching change, what is at stake. The injury report itself is under Key absences and on the Health tab; the week's research, with every source, is on the News tab."
      aside={<span className="flex gap-3"><More tab="health">Health</More><More tab="news">News and sources</More></span>}
    >
      <div data-testid="teaser-news" className="flex flex-col gap-3">
        {n?.consensus_narrative && <p className="m-0 max-w-3xl text-[14px]">{firstSentences(n.consensus_narrative, 2)}</p>}
        {n?.whats_new ? (
          <WhatsNew g={g} items={n.whats_new} />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TeamNews g={g} team={g.away} t={n?.away ?? null} />
            <TeamNews g={g} team={g.home} t={n?.home ?? null} />
          </div>
        )}
        {top && (
          <p className="m-0 max-w-3xl border-l-[3px] border-line pl-3 text-[13px] text-ink-2">
            <span className="font-medium text-ink">The most-cited matchup:</span> {top.text}
          </p>
        )}
        {outside.length > 0 && (
          <p className="m-0 max-w-3xl text-[12.5px] text-ink-2" data-testid="outside-model">
            <span className="font-medium text-ink">Also this week, not in the model:</span>{' '}
            {outside.map(outsideWords).join(' · ')}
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

/** The four stats where the teams sit furthest apart, on the league band (Austin, 2026-12-11: a list of
 * numbers felt thrown in). Framed as style, not an edge: the edge cards above carry that. */
export function TapeTeaser({ g, meta }: { g: Game; meta: Meta }) {
  const rows = tape(g.features, meta)
    .flatMap((t) => t.groups.flatMap((x) => x.rows))
    .filter((r) => r.band)
    .map((r) => ({ r, gap: Math.abs(r.band!.homeV - r.band!.awayV) / (r.band!.q3 - r.band!.q1) }))
    .sort((a, b) => b.gap - a.gap)
    .slice(0, TOP_GAPS)
    .map(({ r }) => r)
  if (rows.length === 0) return null
  return (
    <Card title="Tale of the tape" tab="details" more="Every stat" testid="teaser-tape">
      <p className="mb-1 mt-0 text-[12.5px] text-ink-2">How these two play: the stats where they differ most this season, next to the rest of the league. A contrast in style, not an edge (those are above).</p>
      <div className="mb-1 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-ink-3">
        <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--team-away)]" /> {g.away}</span>
        <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--team-home)]" /> {g.home}</span>
        <span className="inline-flex items-center gap-1"><span className="inline-flex h-2.5 w-6 overflow-hidden rounded-sm bg-[var(--band)]"><span className="ml-1 h-full w-3.5 bg-[var(--band-strong)]" /></span> most teams</span>
      </div>
      <MatchupBand
        away={g.away}
        home={g.home}
        labelWidth={150}
        format={(v, key) => fmtUnit(v, rows.find((r) => r.feature === key)?.unit)}
        rows={rows.map((r) => ({
          key: r.feature, label: <span data-testid={`gap-${r.feature}`} title={r.help}>{r.label}</span>, help: r.help, away: r.band!.awayV, home: r.band!.homeV,
          lo: r.band!.lo, q1: r.band!.q1, med: r.band!.med, q3: r.band!.q3, hi: r.band!.hi, stands: r.band!.stands, flip: r.band!.flip,
        }))}
      />
      <SplitNotes notes={notesFor(g, rows.map((r) => r.feature))} testid="teaser-splits" />
    </Card>
  )
}

export function PreviewHub({ g, meta }: { g: Game; meta: Meta }) {
  const line = hasLine(g)
  return (
    <div className="flex flex-col gap-10" data-testid="preview-hub">
      <LastFour g={g} />
      <Preview g={g} meta={meta} />
      <Lately g={g} />
      <EdgeCardsSection g={g} />
      <PlayersSection g={g} />
      <HowTheyAttack g={g} />
      <KeyAbsences g={g} />
      <NewsSection g={g} meta={meta} />
      <div className={`grid grid-cols-1 gap-4 ${line ? 'md:grid-cols-2' : ''}`}>
        <LineTeaser g={g} />
        <TapeTeaser g={g} meta={meta} />
      </div>
    </div>
  )
}
