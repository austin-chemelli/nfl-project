/**
 * Data access: one fetch per JSON file, validated with the zod contract, cached by TanStack Query.
 * Production reads the public bucket (VITE_DATA_URL); `npm run dev` reads the local data/ folder
 * through the Vite plugin at /data.
 */
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useCallback } from 'react'
import type { z } from 'zod'
import { slateWithYou, withYou } from '../you/augment'
import { useLines } from '../you/current'
import * as C from './contract'

export const DATA_URL: string = (
  import.meta.env.VITE_DATA_URL ??
  (import.meta.env.DEV ? '/data' : 'https://storage.googleapis.com/nfl-project-prod-site')
).replace(/\/$/, '')

export class DataError extends Error {
  readonly path: string
  readonly notFound: boolean
  readonly badShape: boolean
  constructor(path: string, message: string, notFound = false, badShape = false) {
    super(`${path}: ${message}`)
    this.path = path
    this.notFound = notFound
    this.badShape = badShape
  }
}

/** A file that doesn't exist (yet): a week without a slate, a game without a detail file. */
export const isNotFound = (e: unknown): boolean => e instanceof DataError && e.notFound

export async function fetchJson<S extends z.ZodType>(path: string, schema: S): Promise<z.infer<S>> {
  const res = await fetch(`${DATA_URL}/${path}`)
  // GCS answers 403 for a missing object when listing isn't public
  if (res.status === 404 || res.status === 403) throw new DataError(path, 'not found', true)
  if (!res.ok) throw new DataError(path, `HTTP ${res.status}`)
  const parsed = schema.safeParse(await res.json())
  if (!parsed.success) {
    // A contract drift between site.py and this app: fail loudly, with the first issues. Usually
    // a tab opened before a deploy, reading data published after it (ErrorBox offers a reload).
    throw new DataError(path, `unexpected shape: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`, false, true)
  }
  return parsed.data
}

const pad = (n: number) => String(n).padStart(2, '0')
const FIVE_MIN = 5 * 60 * 1000

function useJson<S extends z.ZodType>(key: string, path: string | null, schema: S, select?: (d: z.infer<S>) => z.infer<S>): UseQueryResult<z.infer<S>> {
  return useQuery({
    queryKey: [key, path],
    queryFn: () => fetchJson(path as string, schema),
    enabled: path !== null,
    staleTime: FIVE_MIN,
    retry: (n, e) => !isNotFound(e) && n < 1,
    select,
  })
}

/** The reader's own line added to slates and game files (ADR 0034); the cache keeps the published file. */
function useYouSelect() {
  const { you } = useLines()
  const slate = useCallback((d: C.Slate) => slateWithYou(d, you), [you])
  const game = useCallback((d: C.Game) => withYou(d, you), [you])
  return { slate: you ? slate : undefined, game: you ? game : undefined }
}

export const useMeta = () => useJson('meta', 'site/meta.json', C.Meta)
export const useSlate = (season?: number, week?: number) =>
  useJson('slate', season && week ? `site/slate_${season}_${pad(week)}.json` : null, C.Slate, useYouSelect().slate)
/** Several weeks' slates at once (same cache as `useSlate`): the record of your picks reads every week you picked. */
export const useSlates = (season: number, weeks: number[]) => {
  const select = useYouSelect().slate
  return useQueries({
    queries: weeks.map((w) => {
      const path = `site/slate_${season}_${pad(w)}.json`
      return { queryKey: ['slate', path], queryFn: () => fetchJson(path, C.Slate), staleTime: FIVE_MIN, retry: (n: number, e: unknown) => !isNotFound(e) && n < 1, select }
    }),
  })
}
export const useGame = (id?: string) => useJson('game', id ? `site/game/${id}.json` : null, C.Game, useYouSelect().game)
/** The season's graded games with the composites at each graded lock (ADR 0034): the unofficial record of the reader's line. */
export const useCustomSeason = (season?: number, enabled = true) =>
  useJson('custom', enabled && season ? `site/custom_${season}.json` : null, C.CustomSeason)
export const useTracker = () => useJson('tracker', 'site/tracker.json', C.Tracker)
export const useHypotheses = () => useJson('hypotheses', 'site/hypotheses.json', C.Hypotheses)
export const useCoaches = () => useJson('coaches', 'site/coaches.json', C.Coaches)
export const useBettingMath = () => useJson('betting-math', 'site/betting_math.json', C.BettingMath)
export const useBettingWeek = () => useJson('betting-week', 'site/betting_week.json', C.BettingWeek)
export const useDiyMatrix = (enabled = true) => useJson('diy', enabled ? 'site/diy_matrix.json' : null, C.DiyMatrix)
export const useSeasonFile = (season?: number) =>
  useJson('season', season ? `site/season_${season}.json` : null, C.SeasonFile)
/** Every team's season-to-date feature values (ADR 0019): the League page's Teams tab; a 404 means not built yet. */
export const useTeams = () => useJson('teams', 'site/teams.json', C.TeamsFile)
/** Simulated playoff odds, standings and game leverage (ADR 0019): the League page's other tabs and the slate's stakes line; a 404 means not built yet. */
/** One team's staff and tendencies (ADR 0022); a 404 means not built yet. */
export const useTeam = (code?: string) => useJson('team', code ? `site/team/${code}.json` : null, C.TeamFile)
export const useLeague = () => useJson('league', 'site/league.json', C.LeagueFile)
export const useTrends = () => useJson('trends', 'site/trends.json', C.TrendsFile)
/** Look-alike past seasons and flags (ADR 0019): its own file, read only by the Similar seasons tab; a 404 means not built yet. */
export const useSimilar = () => useJson('similar', 'site/similar.json', C.SimilarFile)
export const useAudit = () => useJson('audit', 'site/audit.json', C.Audit)
/** Post-game retrospective (ADR 0016): ask only once the game has a result; a 404 means not built yet. */
export const useRetro = (id: string | undefined, enabled: boolean) =>
  useJson('retro', id && enabled ? `site/retro/${id}.json` : null, C.RetroGame)
export const useRecap = (season?: number, week?: number, enabled = true) =>
  useJson('recap', enabled && season && week ? `site/recap_${season}_${pad(week)}.json` : null, C.WeekRecap)
