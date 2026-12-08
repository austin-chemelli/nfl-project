import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrast, SURFACE } from './lib/teamColors'

const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8') // vitest runs from web/
const TOKENS = ['--dur-fast', '--dur-base', '--dur-slow', '--dur-draw', '--stagger']

/** The body of the first `{ ... }` block opened by `header`, with nesting balanced. */
function block(header: string): string {
  const start = css.indexOf(header)
  expect(start).toBeGreaterThanOrEqual(0)
  let depth = 0
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++
    else if (css[i] === '}' && --depth === 0) return css.slice(css.indexOf('{', start) + 1, i)
  }
  throw new Error('unbalanced')
}

describe('motion tokens', () => {
  it('defines every token and the easings', () => {
    for (const t of [...TOKENS, '--ease-out', '--ease-in-out']) expect(css).toMatch(new RegExp(`^\\s*${t}:`, 'm'))
  })

  it('reduced motion zeroes every duration and the stagger, and disables view transitions', () => {
    const rm = block('@media (prefers-reduced-motion: reduce)')
    for (const t of TOKENS) expect(rm).toMatch(new RegExp(`${t}:\\s*0ms`))
    expect(rm).toMatch(/::view-transition-group\(\*\)[^{]*\{\s*animation:\s*none/)
  })

  it('the pinned strip slides in on a token, so reduced motion shows it at once', () => {
    expect(css).toMatch(/\.pin-in\s*\{\s*animation:\s*pin-in var\(--dur-base\)/)
  })

  it('no animation or transition declaration uses a literal time', () => {
    const decl = /(?:^|[;{\s])((?:animation|transition)[\w-]*)\s*:([^;}]*)/g
    let found = 0
    for (const m of css.matchAll(decl)) {
      found++
      expect(m[2], `${m[1]}: ${m[2]}`).not.toMatch(/\d*\.?\d+m?s\b/)
    }
    expect(found).toBeGreaterThan(5)
  })
})

/** Every declaration in a block (custom properties and `color-scheme`), comments dropped. */
const decls = (header: string) =>
  Object.fromEntries([...block(header).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1].replace(/^--/, ''), m[2].trim()]))

describe('dark theme tokens', () => {
  const system = decls(':root:where(:not([data-theme="light"])) {')
  const dark = decls(':root[data-theme="dark"] {')
  const light = decls(':root {')
  const cr = (a: string, b: string) => contrast(dark[a], dark[b])

  it('the system-dark and the chosen-dark blocks are identical', () => {
    expect(Object.keys(dark).length).toBeGreaterThan(20)
    expect(dark['color-scheme']).toBe('dark')
    expect(system).toEqual(dark)
  })

  it('every dark color is a 6-digit hex, so the contrast checks below read real values', () => {
    for (const [k, v] of Object.entries(dark)) if (k !== 'color-scheme') expect(v, k).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('team colors are fitted against the card surface of each theme', () => {
    expect(SURFACE.dark).toBe(dark['surface-1'])
    expect(SURFACE.light).toBe(light['surface-1'])
  })

  it('primary text is not pure white and avoids harsh contrast on the page', () => {
    expect(dark['text-primary']).not.toBe('#ffffff')
    expect(cr('text-primary', 'surface-0')).toBeLessThan(15)
  })

  it('body text, secondary text and links clear WCAG AA (4.5:1) on every surface', () => {
    for (const t of ['text-primary', 'text-secondary', 'accent'])
      for (const s of ['surface-0', 'surface-1', 'surface-2']) expect(cr(t, s), `${t} on ${s}`).toBeGreaterThanOrEqual(4.5)
  })

  it('muted text clears 4.5:1 on the page and cards, 3:1 on the raised surface', () => {
    for (const s of ['surface-0', 'surface-1']) expect(cr('text-muted', s), s).toBeGreaterThanOrEqual(4.5)
    expect(cr('text-muted', 'surface-2')).toBeGreaterThanOrEqual(3)
  })

  it('status, approach and diverging colors, used as text and marks, clear 4.5:1 on the cards', () => {
    const colored = ['good', 'warning', 'critical', 'accent-2', 'div-pos', 'div-neg', 'conf-afc', 'conf-nfc', 'series-analyst', 'series-traditionalist', 'series-sharp', 'series-student', 'series-you', 'series-market']
    for (const t of colored) expect(cr(t, 'surface-1'), t).toBeGreaterThanOrEqual(4.5)
    expect(cr('series-ref', 'surface-1')).toBeGreaterThanOrEqual(3)
    expect(cr('band-strong', 'surface-1')).toBeGreaterThanOrEqual(3) // a range on a band
  })

  it('text on a filled status badge (--on-status) clears 4.5:1 in dark, and light keeps white', () => {
    for (const f of ['good', 'critical']) expect(cr('on-status', f), f).toBeGreaterThanOrEqual(4.5)
    expect(light['on-status']).toBe('#ffffff')
  })

  it('the three surfaces step up in lightness: page, card, raised', () => {
    expect(cr('surface-1', 'surface-0')).toBeGreaterThanOrEqual(1.15)
    expect(cr('surface-2', 'surface-1')).toBeGreaterThanOrEqual(1.15)
  })
})
