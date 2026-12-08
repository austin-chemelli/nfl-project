import { describe, expect, it } from 'vitest'
import { markNumber, spanLabel } from './story'

describe('spanLabel', () => {
  it('counts time left in the quarter', () => {
    expect(spanLabel(0, 708)).toBe('Q1 15:00 – Q1 3:12')
    expect(spanLabel(0, 1068)).toBe('Q1 15:00 – Q2 12:12')
    expect(spanLabel(835, 1436)).toBe('Q1 1:05 – Q2 6:04')
  })
  it('reads a t1 at a quarter end as the end of that quarter', () => {
    expect(spanLabel(300, 900)).toBe('Q1 10:00 – Q1 0:00')
    expect(spanLabel(900, 1800)).toBe('Q2 15:00 – Q2 0:00')
    expect(spanLabel(2700, 3600)).toBe('Q4 15:00 – Q4 0:00')
  })
  it('handles overtime', () => {
    expect(spanLabel(3500, 3700)).toBe('Q4 1:40 – OT 8:20')
    expect(spanLabel(3600, 3900)).toBe('OT 10:00 – OT 5:00')
  })
})

describe('markNumber', () => {
  const plays = [{ play_id: 9, t: 500 }, { play_id: 4, t: 100 }] as never
  it('numbers in time order, 1-based', () => {
    expect(markNumber(plays, 4)).toBe(1)
    expect(markNumber(plays, 9)).toBe(2)
    expect(markNumber(plays, 1)).toBeNull()
  })
})

describe('playoff overtime', () => {
  it('counts down 15 minutes from week 19', async () => {
    const { clockLabel, otLength } = await import('./story')
    expect(otLength(18)).toBe(600)
    expect(otLength(19)).toBe(900)
    expect(clockLabel(3600 + 300, false, 900)).toBe('OT 10:00')
    expect(clockLabel(3600 + 900, true, 900)).toBe('OT 0:00')
    expect(clockLabel(3600 + 300, false)).toBe('OT 5:00')
  })
})
