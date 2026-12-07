
import { Card, Section } from '../../../components/ui'
import type { RetroGame, WpPlay } from '../../../data/contract'
import { PossessionStrip, WpChart } from '../../../charts'
import { driveText, factorLabel, markText, orderedPlays, wpLede } from '../helpers'

// ------------------------------------------------------------------------------------ unfolded

export function Unfolded({ r }: { r: RetroGame }) {
  const ws = r.wp_series
  if (!ws) return null
  const describe = (p: WpPlay) => markText(p, r.home, r.away, p.factor ? factorLabel(r, p.factor) : null)
  const plays = orderedPlays(ws)
  return (
    <Section title="How it unfolded" help="Home win chance after every play, from nflfastR's in-game model. It starts from the spread, so it isn't one of our forecasts. Numbered dots are the biggest plays; tap one.">
      <p className="mb-3 text-[15px]">{wpLede(r)}</p>
      <Card>
        <WpChart series={ws} home={r.home} away={r.away} homeScore={r.result.home_score} awayScore={r.result.away_score} describe={describe} />
        {r.drives && r.drives.length > 0 && <PossessionStrip drives={r.drives} endT={ws.end_t} home={r.home} describe={driveText} />}
        {plays.length > 0 && (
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
