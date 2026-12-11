/** The week recap's summary tiles, built from the recap alone (pure, unit-tested). */
import type { WeekRecap } from '../../data/contract'
import { dash, pct } from '../../lib/format'
import { HEADLINE, SHORT, theName } from '../../lib/models'
import type { YouWeek } from './helpers'

export type RecapTile = { id: string; label: string; value: string; sub: string; modelId?: string; help?: string }
export type RecapStrip = { tiles: RecapTile[]; caption: string | null }

/** Under 45% in the market is an upset; closer to even is a toss-up (never called an upset). */
const UPSET_BELOW = 0.45
/** Below this a week's tile says even. It describes one week and isn't a ranking, so it's tighter than the tracker's GAP_BAND. */
const NOISE = 0.005

/**
 * The strip's tiles, from the recap, and the caption to print above them. `total` is the week's game
 * count: while the week is still being played the caption says how few games the tiles rest on, so one
 * Thursday game doesn't read like a verdict next to the tracker's full season. Said once, not in each tile.
 */
export function recapTiles(r: WeekRecap, total?: number, mine: { headline: string; week: YouWeek | null } | null = null): RecapStrip {
  const tiles: RecapTile[] = []
  const done = r.games.length
  const caption = total != null && done < total ? `Week ${r.week} so far: ${done} of ${total} games final` : null
  // the model against the market this week (M35: the personas' weeks are on Build, not ranked here)
  const line = r.models.find((m) => m.model_id === HEADLINE)
  const label = `${theName(HEADLINE)} vs the market`
  if (line?.vs_market != null) {
    const gap = line.vs_market
    const value = Math.abs(gap) < NOISE ? 'Even' : gap < 0 ? 'Scored better' : 'Scored worse'
    const by = Math.abs(gap) < NOISE ? 'about even' : `${Math.abs(gap).toFixed(3)} ${gap < 0 ? 'better' : 'worse'}`
    tiles.push({ id: 'market', label, value, sub: `log loss ${line.log_loss.toFixed(3)}, ${by}`, modelId: HEADLINE, help: 'Log loss, how surprised the forecast was by the results: lower is better. Confidence counts, not just picks.' })
  } else tiles.push({ id: 'market', label, value: dash, sub: done > 0 ? 'no market line' : 'no finished games' })
  const mk = r.models.find((m) => m.model_id === 'market_baseline')
  const name = SHORT[HEADLINE]
  const you = mine?.week ?? null
  if (line && you && mine?.headline === 'you') {
    // the reader's own line leads; the Student's record stays in the sub line. Theirs is computed in the browser, not the public record.
    tiles.push({ id: 'right', label: 'Picks right', value: `${you.right} of ${you.n}`, sub: `${SHORT.you} (unofficial); ${name} ${line.right} of ${line.n}${mk ? `; market ${mk.right} of ${mk.n}` : ''}`, modelId: 'you' })
  } else if (line) tiles.push({ id: 'right', label: 'Picks right', value: `${line.right} of ${line.n}`, sub: `${mk ? `${name}; market ${mk.right} of ${mk.n}` : name}`, modelId: HEADLINE })
  if (you) tiles.push({ id: 'you', label: 'Your line (unofficial)', value: `${you.right} of ${you.n} right`, sub: `log loss ${you.logLoss.toFixed(3)}`, modelId: 'you', help: 'Scored in this browser from the line you saved in Build, on this week\'s graded games. Not locked, not graded, never part of the public record.' })
  const up = r.upsets[0]
  tiles.push(
    up && up.value < UPSET_BELOW
      ? { id: 'upset', label: 'Biggest upset', value: `${up.away} @ ${up.home}`, sub: `winner was ${pct(up.value)} in the market` }
      : { id: 'upset', label: 'Biggest upset', value: 'None', sub: up ? `lowest winner was ${pct(up.value)} in the market` : done > 0 ? 'every favorite won' : 'no finished games' },
  )
  const lucky = r.luckiest[0]
  if (lucky) tiles.push({ id: 'luck', label: 'Luckiest team', value: lucky.team, sub: `${lucky.luck_net >= 0 ? '+' : '−'}${Math.abs(lucky.luck_net).toFixed(1)} pts of pure luck` })
  return { tiles, caption }
}
