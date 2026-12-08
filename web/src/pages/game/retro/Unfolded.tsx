import { useState } from 'react'
import { Card, Section } from '../../../components/ui'
import type { RetroGame, Stretch, StoryPlay, WpPlay } from '../../../data/contract'
import { PossessionStrip, WpChart } from '../../../charts'
import { withCodes } from '../../../lib/teams'
import { driveText, factorLabel, markText, orderedPlays, wpLede } from '../helpers'
import { markNumber, otLength, spanLabel } from './story'

// ------------------------------------------------------------------------------------ unfolded

export function Unfolded({ r }: { r: RetroGame }) {
  const ws = r.wp_series
  const [active, setActive] = useState<number | null>(null)
  if (!ws) return null
  const describe = (p: WpPlay) => markText(p, r.home, r.away, p.factor ? factorLabel(r, p.factor) : null)
  const plays = orderedPlays(ws)
  const story = r.story
  const codes = [r.home, r.away]
  const stretch = story && active !== null ? story.stretches[active] : undefined
  const highlight: [number, number] | null = stretch ? [stretch.t0, stretch.t1] : null
  return (
    <Section
      title={story ? 'How it went' : 'How it unfolded'}
      help={story ? 'Home win chance after every play, from nflfastR\'s in-game model (not one of our forecasts). Numbered dots are the biggest plays; tap one.' : "Home win chance after every play, from nflfastR's in-game model. It starts from the spread, so it isn't one of our forecasts. Numbered dots are the biggest plays; tap one."}
    >
      <p className="mb-3 text-[15px]">{story ? withCodes(story.lede, codes) : wpLede(r)}</p>
      <Card>
        <WpChart series={ws} home={r.home} away={r.away} homeScore={r.result.home_score} awayScore={r.result.away_score} describe={describe} highlight={highlight} />
        {r.drives && r.drives.length > 0 && <PossessionStrip drives={r.drives} endT={ws.end_t} home={r.home} describe={driveText} />}
        {story && story.stretches.length > 0 && (
          <ol className="mt-3 space-y-2 border-t border-line pt-3" aria-label="Stretches of the game">
            {story.stretches.map((s, i) => (
              <StretchRow
                key={i}
                s={s}
                r={r}
                marks={ws.plays}
                sealedId={story.sealed?.play_id ?? null}
                on={active === i}
                onOn={() => setActive(i)}
                onOff={() => setActive((a) => (a === i ? null : a))}
                onToggle={() => setActive((a) => (a === i ? null : i))}
              />
            ))}
          </ol>
        )}
        {!story && plays.length > 0 && (
          <details className="mt-3 border-t border-line pt-2 text-[13px] text-ink-2">
            <summary className="cursor-pointer text-ink-3 hover:text-ink">Turning points</summary>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5">
              {plays.map((p) => {
                const m = describe(p)
                return (
                  <li key={p.play_id}>
                    <span className="font-medium text-ink">{m.title}</span>: {m.team} win chance {m.prob} ({m.swing}). {m.text}
                    {m.counted && <> {m.counted}.</>}
                  </li>
                )
              })}
            </ol>
          </details>
        )}
      </Card>
    </Section>
  )
}

function StretchRow({ s, r, marks, sealedId, on, onOn, onOff, onToggle }: {
  s: Stretch
  r: RetroGame
  marks: WpPlay[]
  sealedId: number | null
  on: boolean
  onOn: () => void
  onOff: () => void
  onToggle: () => void
}) {
  const codes = [r.home, r.away]
  const side = s.team === r.home ? 'home' : s.team === r.away ? 'away' : null
  const border = side ? `var(--team-${side})` : 'var(--border)'
  return (
    <li
      tabIndex={0}
      role="button"
      aria-pressed={on}
      data-testid="stretch"
      data-on={on || undefined}
      onMouseEnter={onOn}
      onMouseLeave={onOff}
      onFocus={onOn}
      onBlur={onOff}
      onClick={onToggle}
      style={{ borderLeftColor: border }}
      className={`cursor-pointer rounded-sm border-l-[3px] py-1 pl-3 text-[13px] text-ink-2 outline-none focus-visible:ring-2 focus-visible:ring-accent ${on ? 'bg-surface-2' : ''}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-[15px] font-semibold text-ink">{s.label}</span>
        <span className="tabular-nums text-ink-3">{r.away} {s.away_score} · {r.home} {s.home_score}</span>
      </div>
      <div className="text-[12px] text-ink-3">{spanLabel(s.t0, s.t1, otLength(r.week))}</div>
      <p className="mt-0.5">{withCodes(s.sentence, codes)}</p>
      {s.plays.length > 0 && (
        <ul className="mt-1 space-y-1">
          {s.plays.map((p) => <PlayLine key={p.play_id} p={p} marks={marks} sealed={p.play_id === sealedId} />)}
        </ul>
      )}
    </li>
  )
}

function PlayLine({ p, marks, sealed }: { p: StoryPlay; marks: WpPlay[]; sealed: boolean }) {
  const n = markNumber(marks, p.play_id)
  return (
    <li className="flex items-start gap-1.5 text-[12px] text-ink-3">
      {n !== null && (
        <span aria-label={`Turning point ${n}`} className="mt-px inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-ink-3 text-[10px] font-bold text-ink">{n}</span>
      )}
      <span className="min-w-0">
        {p.qtr > 4 ? "OT" : `Q${p.qtr}`} {p.clock}{p.team ? ` · ${p.team}` : ''} — {p.text}
        {sealed && <span className="ml-1.5 rounded-sm bg-surface-2 px-1 font-medium text-ink">Sealed it</span>}
      </span>
    </li>
  )
}
