import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { RetroGame, type Drive } from '../../../data/contract'
import { driveEnding, driveLede, keyPlayLine, spot } from './drives'

const d = (o: Partial<Drive>): Drive => ({ n: 1, team: 'ARI', qtr: 1, t0: 0, t1: 100, start_yl: 25, end_yl: 40, plays: 5, result: 'Punt', ...o })
const fix = (name: string) => RetroGame.parse(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, `../../../test/fixtures/site/retro/${name}.json`), 'utf8')))

describe('driveLede', () => {
  it('keeps the old sentence when nothing was turned over, and adds turnovers when there were', () => {
    expect(driveLede({ away: 'CAR', home: 'GB', drives: [d({ team: 'CAR' }), d({ team: 'GB', result: 'Touchdown' })] })).toBe('CAR scored on 0 of 1 drives, GB on 1 of 1.')
    const r = fix('2026_13_PHI_ARI')
    expect(driveLede(r)).toMatch(/; 5 turnovers, one returned for a touchdown\.$/)
    // only interceptions and lost fumbles, as the Turnovers phase counts them
    expect(driveLede({ away: 'A', home: 'H', drives: [d({ team: 'A', turnover: 'downs' })] })).toBe('A scored on 0 of 1 drives, H on 0 of 0.')
    expect(driveLede({ away: 'A', home: 'H', drives: [d({ team: 'A', turnover: 'fumble' })] })).toBe('A scored on 0 of 1 drives, H on 0 of 0; 1 turnover.')
  })
})

describe('driveEnding', () => {
  it('names the turnover and who scored on it', () => {
    expect(driveEnding(d({ turnover: 'interception', defense_td: true }), 'ARI', 'PHI')).toBe('Interception, returned for a PHI touchdown')
    expect(driveEnding(d({ turnover: 'fumble' }), 'ARI', 'PHI')).toBe('Fumble lost')
    expect(driveEnding(d({ turnover: 'downs' }), 'ARI', 'PHI')).toBe('Turnover on downs')
    expect(driveEnding(d({ turnover: 'punt_return', defense_td: true }), 'ARI', 'PHI')).toBe('Punt returned for a touchdown')
    expect(driveEnding(d({ result: 'Field goal' }), 'ARI', 'PHI')).toBe('Field goal')
    expect(driveEnding(d({ result: null }), 'ARI', 'PHI')).toBe('Result not recorded')
  })
})

describe('spot', () => {
  it('puts the ball in field terms', () => {
    expect(spot(40, 'ARI', 'PHI')).toBe('ARI 40')
    expect(spot(65, 'ARI', 'PHI')).toBe('PHI 35')
    expect(spot(50, 'ARI', 'PHI')).toBe('50')
    expect(spot(null, 'ARI', 'PHI')).toBeNull()
  })
  it('writes a key play line', () => {
    const s = { play_id: 1, t: 0, qtr: 1, clock: '1:00', team: 'ARI', down: 3, togo: 4, yl: 40, kind: 'pass', yards: 5, text: 'K.Slovis pass', tags: [], wpa: 0, key: true }
    expect(keyPlayLine(s, 'ARI', 'PHI')).toBe('3rd & 4 · ARI 40 · K.Slovis pass')
  })
})
