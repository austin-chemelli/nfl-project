import { Help } from '../../../components/Help'
import { Card, Section, TableScroll, td, th } from '../../../components/ui'
import type { RetroGame } from '../../../data/contract'
import { withCodes } from '../../../lib/teams'
import { dash, pct, ptsSide } from '../../../lib/format'
import { deservedValue, deservedView, playedLikeSteps } from '../helpers'
import { buildLadder, marginText, stepText, type LadderStep } from './ladder'

// ------------------------------------------------------------------------------------ headlines

export function Headlines({ r }: { r: RetroGame }) {
  if (r.headlines.length === 0) return null
  return (
    <Section title="What happened" help="A few plain-language takeaways, each computed from the numbers below. They describe the game; they do not prove why it went that way.">
      <ul className="list-disc space-y-1.5 pl-5 text-[15px]">
        {r.headlines.map((h) => (
          <li key={h}>{withCodes(h, [r.away, r.home])}</li>
        ))}
      </ul>
    </Section>
  )
}

// ------------------------------------------------------------------------- deserved to win

const posOf = (x: number, domain: number) => 50 + (50 * x) / domain

/**
 * One row on a grid: label (with its details behind help) and a short line, the bar, the value.
 * Every bar starts at "even" and runs toward the team the piece favored (Austin, 2026-12-08: a
 * waterfall's bars that start mid-axis and cross it read as noise). The adding-up is in the values.
 */
function LadderRow({ s, r, domain }: { s: LadderStep; r: RetroGame; domain: number }) {
  const color = s.value > 0 ? 'var(--team-home)' : 'var(--team-away)'
  const sub = s.kind === 'subtotal'
  const text = sub ? marginText(s.value, r.home, r.away, s.id === 'final' ? 0 : 1) : stepText(s.value, r.home, r.away)
  const lo = Math.min(0, s.value)
  const hi = Math.max(0, s.value)
  const note = [...s.lines, ...(s.parts ?? []).map((p) => `${p.label.toLowerCase()} ${stepText(p.value, r.home, r.away)}`)].join(' · ')
  return (
    <li
      className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-1.5 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_5.5rem] ${sub ? 'border-t border-line' : ''}`}
      data-testid={`ladder-${s.id}`}
    >
      <div className="min-w-0">
        <div className={`text-[14px] ${sub ? 'font-semibold' : 'font-medium'}`}>{s.help ? <Help text={s.help}>{s.label}</Help> : s.label}</div>
        {note && <div className="text-[12px] leading-snug text-ink-3" data-testid={s.parts?.length ? 'ladder-parts' : undefined}>{note}</div>}
      </div>
      <div className="relative order-3 col-span-2 h-3 rounded-sm bg-surface-2 sm:order-none sm:col-span-1" aria-hidden>
        <div
          className="absolute inset-y-0 rounded-sm"
          style={{ left: `${posOf(lo, domain)}%`, width: `max(2px, ${(100 * (hi - lo)) / (2 * domain)}%)`, background: color, opacity: sub ? 1 : 0.85 }}
        />
        <div className="absolute -inset-y-0.5 left-1/2 w-px bg-[var(--text-muted)]" />
      </div>
      <span className={`tabular text-right text-[14px] ${sub ? 'font-semibold' : 'font-medium'}`} style={{ color: Math.abs(s.value) < 0.05 ? undefined : color }}>{text}</span>
    </li>
  )
}

/** The top of the retro: who deserved to win, how the plays add up to it, and how the final differs. */
export function WhatHappened({ r }: { r: RetroGame }) {
  const v = deservedView(r)
  if (!v) return null
  const { d } = v
  const ladder = buildLadder(r)
  const winnerVar = d.winner === r.home ? 'var(--team-home)' : 'var(--team-away)'
  const m = r.result.margin
  const won = m > 0 ? r.home : m < 0 ? r.away : null
  return (
    <Section
      title="Deserved to win"
      help="Who the plays said should have won. Efficiency, scoring chances and giveaways add up to a margin in points; the meter turns that into a win chance."
    >
      <Card>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="text-[12px] font-medium uppercase tracking-wide text-ink-3">Deserved to win</h3>
          <span className="text-[13px] text-ink-3">{v.garbage}</span>
        </div>
        <p className="mt-1 text-[22px] font-semibold leading-tight" data-testid="deserved-headline">
          {v.tossUp ? <>Toss-up <span className="tabular text-ink-2">· {d.winner} {v.pWinner}%</span></> : <><span style={{ color: winnerVar }}>{d.winner}</span> <span className="tabular">{v.pWinner}%</span></>}
        </p>
        <div className="mt-2 flex items-center justify-between text-[13px]">
          <span className="font-medium">{r.away} {100 - v.pHome}%{won === r.away && <span className="ml-1 text-[var(--good)]">✓ won</span>}</span>
          <span className="font-medium">{won === r.home && <span className="mr-1 text-[var(--good)]">won ✓</span>}{r.home} {v.pHome}%</span>
        </div>
        <div className="relative mt-1 flex h-4 overflow-hidden rounded" role="img" aria-label={`Deserved to win: ${r.home} ${v.pHome}%, ${r.away} ${100 - v.pHome}%`}>
          <div style={{ width: `${100 - v.pHome}%`, background: 'var(--team-away)' }} />
          <div style={{ width: `${v.pHome}%`, background: 'var(--team-home)' }} />
          <div aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-[var(--surface)]" />
        </div>
        <p className="mt-3 text-[15px]">{withCodes(d.sentence, [r.away, r.home])}</p>

        {ladder && (
          <div className="mt-4 border-t border-line pt-3">
            <h3 className="mb-1 text-[12px] font-medium uppercase tracking-wide text-ink-3">
              <Help text="Each bar is points toward one team, from even in the middle. The three factors add up to the plays; the plays, bounces and everything else add up to the final.">How it adds up</Help>
            </h3>
            <div className="mt-2 grid grid-cols-[1fr_auto_1fr] text-[12px] font-medium text-ink-3 sm:ml-[calc(15rem+0.75rem)] sm:mr-[calc(5.5rem+0.75rem)]" aria-hidden>
              <span>← {r.away}</span>
              <span>even</span>
              <span className="text-right">{r.home} →</span>
            </div>
            <ol className="m-0 list-none p-0" aria-label="How the deserved margin adds up to the final, in points" data-testid="ladder">
              {ladder.steps.map((s) => (
                <LadderRow key={s.id} s={s} r={r} domain={ladder.domain} />
              ))}
            </ol>
          </div>
        )}

        <details className="mt-3 border-t border-line pt-2 text-[13px]">
          <summary className="cursor-pointer text-ink-3 hover:text-ink">The numbers</summary>
          <TableScroll>
            <table className="mt-2 w-full border-collapse text-[14px]">
              <thead>
                <tr><th className={th}>Factor</th><th className={th}>{r.away}</th><th className={th}>{r.home}</th><th className={th}>Points</th></tr>
              </thead>
              <tbody>
                {v.weighted.map((f) => (
                  <tr key={f.factor}>
                    <td className={td}><Help text={`${f.note}.`}>{f.label}</Help></td>
                    <td className={`${td} tabular`}>{f.away_detail ?? deservedValue(f, f.away)}</td>
                    <td className={`${td} tabular`}>{f.home_detail ?? deservedValue(f, f.home)}</td>
                    <td className={`${td} tabular`}>{f.pts == null ? dash : ptsSide(f.pts, r.home, r.away)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </details>
      </Card>
      {!r.story && r.headlines.length > 0 && (
        <>
          <h3 className="mb-1 mt-4 text-[12px] font-medium uppercase tracking-wide text-ink-3">Key points</h3>
          <ul className="list-disc space-y-1.5 pl-5 text-[15px]">
            {r.headlines.map((h) => (
              <li key={h}>{withCodes(h, [r.away, r.home])}</li>
            ))}
          </ul>
        </>
      )}
    </Section>
  )
}

// ------------------------------------------------------------------------------------ played like

export function PlayedLike({ r }: { r: RetroGame }) {
  const pl = r.played_like
  const m = r.result.margin
  const winner = m > 0 ? r.home : m < 0 ? r.away : null
  const homeW = Math.round(100 * pl.p_home)
  const label = (team: string, p: number) => (
    <div className="flex flex-col">
      <span className="font-semibold">{team}</span>
      <span className="tabular text-ink-2">{pct(p)}</span>
      {winner === team && <span className="text-[12px] font-medium text-[var(--good)]">✓ won</span>}
    </div>
  )
  return (
    <Section
      title="Played like"
      help="How often a team wins when it plays as efficiently as each side did here, turnovers aside, by league history. It asks whether the result matched the play."
    >
      <Card>
        <div className="flex items-start justify-between gap-3">
          {label(r.away, 1 - pl.p_home)}
          <div className="text-right">{label(r.home, pl.p_home)}</div>
        </div>
        <div
          className="mt-2 flex h-4 overflow-hidden rounded"
          role="img"
          aria-label={`Played like: ${r.home} ${homeW}%, ${r.away} ${100 - homeW}%`}
        >
          <div style={{ width: `${100 - homeW}%`, background: 'var(--team-away)' }} />
          <div style={{ width: `${homeW}%`, background: 'var(--team-home)' }} />
        </div>
        <PlayedLikeInputs r={r} />
      </Card>
    </Section>
  )
}

/** What went into the verdict. Absent on retros built before schema 3. */
function PlayedLikeInputs({ r }: { r: RetroGame }) {
  const steps = playedLikeSteps(r)
  // the headline says the verdict; the sentence only stands in where the steps are missing (old retros)
  // old retros: the headline already says the verdict, so nothing to add
  if (!steps) return null
  return (
    <div className="mt-3 border-t border-line pt-3">
      <h3 className="mb-1 text-[12px] font-medium uppercase tracking-wide text-ink-3">
        <Help text={steps.sentence}>What goes into it</Help>
      </h3>
      <TableScroll>
        <table className="w-full border-collapse text-[14px]">
          <thead>
            <tr><th className={th}>Turnovers aside</th><th className={th}>{r.away}</th><th className={th}>{r.home}</th><th className={th}>Role</th></tr>
          </thead>
          <tbody>
            <tr>
              <td className={td}><Help text="Expected points added per play, leaving out interceptions and lost fumbles. This is the one number the verdict is built on.">EPA per play</Help></td>
              <td className={`${td} tabular`}>{steps.awayEpa}</td>
              <td className={`${td} tabular`}>{steps.homeEpa}</td>
              <td className={`${td} text-ink-2`}>decides it</td>
            </tr>
            <tr className="text-ink-3">
              <td className={td}><Help text="Share of plays that improved the scoring outlook. It tracks EPA so closely that it adds nothing once EPA is counted, so it carries no weight here.">Success rate</Help></td>
              <td className={`${td} tabular`}>{steps.awaySuccess}</td>
              <td className={`${td} tabular`}>{steps.homeSuccess}</td>
              <td className={td}>context</td>
            </tr>
          </tbody>
        </table>
      </TableScroll>
    </div>
  )
}
