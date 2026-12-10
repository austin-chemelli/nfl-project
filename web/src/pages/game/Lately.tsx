/**
 * "Lately" on the game Preview (M34): where each team's recent games differ from its season, with what
 * history says about changes like it. Context only, none of it is in the line. The sentences are written in
 * Python (src/nfl/trends.py); this file only places them.
 */
import { Section } from '../../components/ui'
import type { FormStory, Game } from '../../data/contract'

const PER_TEAM = 2

/** One story: the sentence, the line under it, a "watch for" note and what history says. */
export function StoryText({ s }: { s: FormStory }) {
  return (
    <div data-testid="form-story" className="min-w-0">
      <p className="m-0 text-ink">{s.sentence}</p>
      {s.sub && <p className="m-0 mt-0.5 text-[13px] text-ink-2">{s.sub}</p>}
      {s.watch && <p className="m-0 mt-1 border-l-2 border-[var(--warning)] pl-2 text-[13px] text-ink">{s.watch}</p>}
      {s.label_text && <p className="m-0 mt-1 text-[12px] text-ink-3">{s.label_text}</p>}
    </div>
  )
}

export function Lately({ g }: { g: Game }) {
  if (!g.form) return null
  const sides = [
    { team: g.away, color: 'var(--team-away)', stories: g.form.away.filter((s) => s.preview).slice(0, PER_TEAM) },
    { team: g.home, color: 'var(--team-home)', stories: g.form.home.filter((s) => s.preview).slice(0, PER_TEAM) },
  ].filter((s) => s.stories.length > 0)
  if (sides.length === 0) return null
  return (
    <Section title="Lately" help="What changed in recent games, and how often changes like it lasted. Context: none of it is in the line.">
      <div data-testid="lately" className="grid gap-5 md:grid-cols-2">
        {sides.map((s) => (
          <div key={s.team} data-testid={`lately-${s.team}`} className="flex min-w-0 flex-col gap-3">
            <h4 className="m-0 flex items-center gap-2 text-[14px] font-semibold">
              <span className="inline-block h-3 w-3 rounded-sm" style={{ background: s.color }} />
              {s.team}
            </h4>
            {s.stories.map((st, i) => (
              <StoryText key={`${st.kind}-${i}`} s={st} />
            ))}
          </div>
        ))}
      </div>
    </Section>
  )
}
