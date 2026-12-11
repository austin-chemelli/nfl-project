import type { CardGame } from '../../data/contract'
import { american } from '../../lib/format'

/** The card's labels predate the site's names (ADR 0039): "Student likes it less" reads "The model likes it less". */
export const modelWords = (t: string): string => t.replace(/^Student\b/, 'The model').replace(/\bStudent\b/g, 'the model')

/** One sentence for the Bets card's read of a game: "NE +195 is one of this week's targets: underdog lean." */
export function betsLede(g: CardGame): string {
  const t = g.sides.find((s) => s.view === 'target')
  if (t) return `${t.team}${t.price != null ? ` ${american(t.price)}` : ''} is one of this week's targets${t.label ? `: ${modelWords(t.label).charAt(0).toLowerCase()}${modelWords(t.label).slice(1)}` : ''}.`
  const skips = g.sides.filter((s) => s.view === 'avoid')
  if (skips.length === 2) return 'Both sides are on the skip list: bets like these have lost money.'
  if (skips.length === 1) return `Nothing to target here, and ${skips[0].team} is a skip.`
  return 'Nothing to target or skip here.'
}
