import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { RetroGame } from '../../../data/contract'
import { buildLadder, marginText, stepText } from './ladder'

const load = (name: string) =>
  RetroGame.parse(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, `../../../test/fixtures/site/retro/${name}.json`), 'utf8')))

const sumSteps = (l: NonNullable<ReturnType<typeof buildLadder>>) =>
  Math.round(l.steps.filter((s) => s.kind === 'step').reduce((a, s) => a + s.value, 0) * 10) / 10

describe('buildLadder', () => {
  const r = load('2026_13_PHI_ARI')

  it('adds the steps up to the final margin, with the subtotals in place', () => {
    const l = buildLadder(r)!
    expect(l.steps.map((s) => s.id)).toEqual(['efficiency', 'chances', 'giveaways', 'plays', 'bounces', 'rest', 'final'])
    expect(sumSteps(l)).toBe(r.result.margin)
    const plays = l.steps.find((s) => s.id === 'plays')!
    expect(plays.value).toBe(-0.6)
    expect(plays.to).toBe(-0.6)
    expect(l.steps.find((s) => s.id === 'final')!.to).toBe(1)
    expect(l.steps.slice(0, 3).reduce((a, s) => a + s.value, 0)).toBeCloseTo(-0.6, 5)
    expect(l.sentence).toBe('Teams that out-play an opponent by 0.6 points win 55% of the time.')
  })

  it('draws each step from the running total before it to the total after', () => {
    const l = buildLadder(r)!
    const steps = l.steps.filter((s) => s.kind === 'step')
    steps.forEach((s, i) => {
      expect(s.to).toBeCloseTo(s.from + s.value, 5)
      if (i > 0) expect(s.from).toBeCloseTo(steps[i - 1].to, 5)
    })
    // efficiency and chances carry the total from 0 to the home side, giveaways bring it back across zero
    const giv = l.steps.find((s) => s.id === 'giveaways')!
    expect(giv.from).toBeGreaterThan(0)
    expect(giv.to).toBeLessThan(0)
    expect(l.domain).toBeGreaterThanOrEqual(Math.max(...l.steps.map((s) => Math.abs(s.to))))
  })

  it('lists the pure-luck parts without the zero ones', () => {
    const l = buildLadder(r)!
    const b = l.steps.find((s) => s.id === 'bounces')!
    expect(b.parts!.length).toBeGreaterThan(0)
    expect(b.parts!.every((p) => p.value !== 0)).toBe(true)
    expect(Math.round(b.parts!.reduce((a, p) => a + p.value, 0) * 10) / 10).toBe(b.value)
  })

  it('handles a tie', () => {
    const tie = { ...r, result: { ...r.result, home_score: 20, away_score: 20, margin: 0 } }
    const l = buildLadder(tie)!
    expect(sumSteps(l)).toBe(0)
    expect(l.steps.at(-1)).toMatchObject({ id: 'final', value: 0, to: 0 })
    expect(marginText(0, 'ARI', 'PHI', 0)).toBe('even')
  })

  it('works on a record without per_unit, detail or k', () => {
    const old = {
      ...r,
      deserved: {
        ...r.deserved!,
        k: null,
        factors: r.deserved!.factors.map((f) => ({ ...f, per_unit: null, home_detail: null, away_detail: null })),
      },
    }
    const l = buildLadder(old)!
    expect(sumSteps(l)).toBe(r.result.margin)
    expect(l.sentence).toBeNull()
    expect(l.steps[0].lines).toHaveLength(1) // one short line comparing the teams
    expect(l.steps.find((s) => s.id === 'plays')!.lines).toHaveLength(0) // no k, no win chance
    expect(l.steps[0].lines[0]).toMatch(/^PHI \+0\.19/)
  })

  it('is null before schema 8', () => {
    expect(buildLadder({ ...r, deserved: undefined })).toBeNull()
  })

  it('prints sides', () => {
    expect(stepText(2.7, 'ARI', 'PHI')).toBe('ARI +2.7')
    expect(stepText(-3.9, 'ARI', 'PHI')).toBe('PHI +3.9')
    expect(marginText(-0.6, 'ARI', 'PHI')).toBe('PHI by 0.6')
  })
})
