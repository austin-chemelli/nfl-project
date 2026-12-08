import type { WpPlay } from '../../../data/contract'

const QUARTER = 900
/** Overtime is 10 minutes in the regular season, 15 in the playoffs (week 19 and later). */
export const otLength = (week: number) => (week >= 19 ? 900 : 600)
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

/** A point in the game from elapsed seconds. `end` reads a quarter boundary as the end of the quarter that just finished. */
export function clockLabel(t: number, end = false, ot = 600): string {
  if (t > 3600 || (t === 3600 && !end)) {
    // time left in the overtime period; playoff games can play more than one
    const into = t - 3600
    const done = end && into > 0 && into % ot === 0
    return `OT ${mmss(done ? 0 : ot - (into % ot))}`
  }
  const q = Math.min(4, Math.max(1, end ? Math.ceil(t / QUARTER) : Math.floor(t / QUARTER) + 1))
  return `Q${q} ${mmss(q * QUARTER - t)}`
}

/** "Q1 15:00 – Q2 3:12": time left in the quarter at the start and end of a stretch. */
export const spanLabel = (t0: number, t1: number, ot = 600): string => `${clockLabel(t0, false, ot)} – ${clockLabel(t1, true, ot)}`

/** The chart's turning-point number (1-based, time order) for a play id, or null if it isn't a mark. */
export function markNumber(plays: WpPlay[], playId: number): number | null {
  const i = [...plays].sort((a, b) => a.t - b.t).findIndex((p) => p.play_id === playId)
  return i < 0 ? null : i + 1
}
