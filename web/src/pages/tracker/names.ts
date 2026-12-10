import type { Meta } from '../../data/contract'
import { HEADLINE, SHORT, theNameLower } from '../../lib/models'
import { shortName } from './helpers'

/** Short label for a model id ("Analyst", "Market"). */
export function label(id: string): string {
  return SHORT[id] ?? id
}

/** Name for mid-sentence use: "the Analyst", "the Elo line". */
export function sentenceName(meta: Meta, id: string): string {
  if (id === HEADLINE) return theNameLower(id) // "the model", not the config's persona-era name
  const a = meta.approaches.find((x) => x.id === id)
  if (a) return shortName(a.name)
  return `the ${label(id)} line`
}

/** The lines the tracker leads with (M35): the model and the market; the personas' records are on Build. */
export const KEY_LINES = ['student', 'market_baseline'] as const
export const REF_LINES = ['elo_v0', 'home_naive'] as const
