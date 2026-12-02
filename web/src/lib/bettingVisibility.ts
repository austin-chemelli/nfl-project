/** Who can reach each part of the betting guide (ADR 0033). */
export type Visibility = 'public' | 'unlisted' | 'dev'

/**
 * ADR 0033: the math public from the start; the weekly card and the bet log public since 2026-11-29 (Austin;
 * they were unlisted at launch). One line to change each.
 * - `public`: routed and in the nav.
 * - `unlisted`: routed in production (reachable by URL) but in no nav or link on public pages, and the page asks search engines to skip it.
 * - `dev`: only in `npm run dev` (a NotFound in production), like hiddenPages.ts.
 */
export const BETTING_VISIBILITY: Record<'math' | 'card' | 'log', Visibility> = { math: 'public', card: 'public', log: 'public' }

/** Can this part be opened by URL? Everything can in development. */
export const reachable = (v: Visibility): boolean => import.meta.env.DEV || v !== 'dev'

/** Does this part appear in the nav and in links on public pages? Everything does in development. */
export const listed = (v: Visibility): boolean => import.meta.env.DEV || v === 'public'
