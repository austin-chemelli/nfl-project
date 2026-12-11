import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { FinePrint } from '../components/FinePrint'
import { Card, Loaded, Page, Section } from '../components/ui'
import { useDiyMatrix, useMeta, useTracker } from '../data/api'
import type { DiyMatrix, Meta } from '../data/contract'
import { decodeWeights, encodeWeights, evaluate, normalize, personaWeights, pointsFromWeights, weightsFor, type GroupWeights } from '../diy'
import { BudgetDonut } from './build/charts'
import { GroupSliders } from './build/Controls'
import { blankPoints, headingShares, rampColor } from './build/points'
import { Aging, Bets, ByContext, Calibration, Divergence, FitTowardYou, Headline, SeasonByseason, type Baseline } from './build/Results'
import { HeldOut } from './build/HeldOut'
import { SavePanel } from './build/SavePanel'
import { PersonaHistory } from './build/PersonaHistory'
import { SplitThisWeek } from './build/SplitThisWeek'
import { StartingPoints } from './build/StartingPoints'
import { migrate, useSaved } from '../you/store'
import { PERSONAS, theName } from '../lib/models'

const HIDDEN_SEASONS = 3
const SETTLE_MS = 250

// the model goes by its site name, not the persona-era name meta.json still carries (ADR 0039)
const personaName = (meta: Meta, matrix: DiyMatrix, id: string) =>
  id === 'student' ? theName(id) : meta.approaches.find((a) => a.id === id)?.name ?? matrix.personas[id]?.name ?? id

/** Smooth scrolling only without prefers-reduced-motion (ADR 0020). */
const scrollBehavior = (): ScrollBehavior =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'

export default function BuildPage() {
  const meta = useMeta()
  const matrix = useDiyMatrix()
  return (
    <Page
      title="Build your own approach"
      lede="Spend attention points on what you think wins games, or start from one of three kinds of fan, see how those beliefs would have done in every game since 2005, and save them as your own line beside the model and the market."
    >
      <Loaded q={meta} what="the groups">
        {(m) => <Loaded q={matrix} what="the game matrix">{(mx) => <Builder meta={m} matrix={mx} />}</Loaded>}
      </Loaded>
    </Page>
  )
}

function Builder({ meta, matrix }: { meta: Meta; matrix: DiyMatrix }) {
  const { hash } = useLocation()
  // links to /build#starting-points (tracker, game, Method) arrive before this page has rendered,
  // so the router's own hash scroll finds nothing: scroll once the section exists
  useEffect(() => {
    if (!hash) return
    document.getElementById(hash.slice(1))?.scrollIntoView?.({ behavior: scrollBehavior(), block: 'start' })
  }, [hash])
  const [sp, setSp] = useSearchParams()
  const tracker = useTracker()
  const active = useMemo(() => matrix.groups.filter((g) => !matrix.inactive.includes(g)), [matrix])
  const groups = meta.groups.groups.filter((g) => matrix.groups.includes(g.id))
  const context = meta.groups.groups.filter((g) => g.context_only)
  const saved = useSaved()
  const custom = meta.custom ?? null
  const savedPoints = useMemo(
    () => (saved && custom ? migrate(saved, custom.groups, custom.registry_version).points : null),
    [saved, custom],
  )
  const lastSeason = Math.max(...matrix.columns.season)
  const hiddenFrom = lastSeason - HIDDEN_SEASONS + 1
  const hide = sp.get('hide') === '1'
  const maxSeason = hide ? hiddenFrom - 1 : null

  // Points are shareable as ?w=, but a drag fires hundreds of input events and Safari/Firefox throw
  // past ~100 history.replaceState calls in a few seconds. So sliders move local state; the URL and
  // the (phone-expensive) evaluation follow once the drag pauses for SETTLE_MS.
  const wParam = sp.get('w')
  // a returning reader starts from their saved approach; a shared link wins
  const fromUrl: GroupWeights = useMemo(() => {
    const d = wParam != null ? decodeWeights(wParam) : savedPoints ?? blankPoints(active)
    return Object.fromEntries(Object.entries(d).filter(([g]) => matrix.groups.includes(g)))
  }, [wParam, active, savedPoints, matrix.groups])
  const [points, setPoints] = useState(fromUrl)
  const [settled, setSettled] = useState(fromUrl)
  const written = useRef(wParam)
  useEffect(() => {
    // the URL changed from outside (back button, a pasted link): adopt it
    if (wParam === written.current) return
    written.current = wParam
    setPoints(fromUrl)
    setSettled(fromUrl)
  }, [wParam, fromUrl])

  const writeUrl = useCallback((next: GroupWeights, extra?: Record<string, string | null>) => {
    written.current = encodeWeights(next)
    setSp((prev) => {
      const n = new URLSearchParams(prev)
      n.set('w', written.current as string)
      for (const [k, v] of Object.entries(extra ?? {})) {
        if (v == null) n.delete(k)
        else n.set(k, v)
      }
      return n
    }, { replace: true, preventScrollReset: true })
  }, [setSp])
  useEffect(() => {
    if (points === settled) return
    const t = setTimeout(() => {
      setSettled(points)
      writeUrl(points)
    }, SETTLE_MS)
    return () => clearTimeout(t)
  }, [points, settled, writeUrl])
  /** Presets, fit-toward and the hide toggle apply at once. */
  const update = (next: GroupWeights, extra?: Record<string, string | null>) => {
    setPoints(next)
    setSettled(next)
    writeUrl(next, extra)
  }

  const { weights: liveWeights, total, capped } = useMemo(() => normalize(points), [points])
  const { weights } = useMemo(() => normalize(settled), [settled])
  const stale = points !== settled

  // Baselines don't depend on the sliders: computed once per window, after the first paint so the
  // controls appear immediately (the four evaluations cost ~100 ms together).
  const [done, setDone] = useState<{ key: string; list: Baseline[] } | null>(null)
  const baseKey = String(maxSeason)
  useEffect(() => {
    const t = setTimeout(() => {
      const list = [...PERSONAS, 'student' as const].map((id) => ({
        id, name: personaName(meta, matrix, id),
        ev: evaluate(id === 'student' ? weightsFor('student', matrix, {}) : personaWeights(id, matrix), matrix, { maxSeason }),
      }))
      setDone({ key: baseKey, list })
    }, 0)
    return () => clearTimeout(t)
  }, [matrix, meta, maxSeason, baseKey])
  const baselines: Baseline[] = done?.key === baseKey ? done.list : []
  const settledTotal = Object.values(weights).some((v) => v !== 0)
  const mine = useMemo(() => (settledTotal ? evaluate(weights, matrix, { maxSeason }) : null), [weights, matrix, maxSeason, settledTotal])

  // each starting point says what it is (Austin, 2026-12-11): the persona's belief in a line and what it leans on
  const presets: { id: string; label: string; about: string; leans?: string; points: GroupWeights }[] = [
    ...(savedPoints ? [{ id: 'saved', label: `Your saved approach (${saved?.name})`, about: 'The weights you saved last.', points: savedPoints }] : []),
    { id: 'blank', label: 'Blank (equal weights)', about: 'Every group weighted the same: start from nothing.', points: blankPoints(active) },
    ...PERSONAS.map((id) => {
      const a = meta.approaches.find((x) => x.id === id)
      return {
        id,
        label: personaName(meta, matrix, id),
        about: a ? `${a.blurb.split(/[.:]/)[0]}.` : '',
        leans: a?.emphasis.length ? a.emphasis.map((g) => meta.groups.groups.find((x) => x.id === g)?.name ?? g).join(', ') : undefined,
        points: pointsFromWeights(personaWeights(id, matrix), matrix.groups),
      }
    }),
    { id: 'student', label: 'What the data says (the model)', about: 'The weights the model learned from past results.', points: pointsFromWeights(matrix.student_fitted[String(lastSeason)]?.W ?? {}, matrix.groups) },
  ]
  const toStartingPoints = () => document.getElementById('starting-points')?.scrollIntoView?.({ behavior: scrollBehavior(), block: 'start' })
  const shares = Object.fromEntries(Object.entries(liveWeights).map(([g, v]) => [g, 100 * Math.abs(v)]))
  const rows = headingShares(liveWeights, groups, meta.groups.headings)

  return (
    <>
      <div id="build-top" className="scroll-mt-20" />
      <Section title="Start from">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="presets">
          {presets.map((p) => (
            <button key={p.id} type="button" onClick={() => update(p.points)} className="flex flex-col rounded-md border border-line bg-surface-1 px-3 py-2 text-left hover:bg-surface-2">
              <span className="text-[14px] font-medium text-ink">{p.label}</span>
              {p.about && <span className="mt-0.5 text-[12.5px] leading-snug text-ink-2">{p.about}</span>}
              {p.leans && <span className="mt-0.5 text-[12px] text-ink-3">Leans on {p.leans}</span>}
            </button>
          ))}
        </div>
        <button type="button" onClick={toStartingPoints} className="mt-2 cursor-pointer border-0 bg-transparent p-0 text-[13px] text-accent hover:underline">
          What the Traditionalist, the Analyst and the Sharp believe, with their weights and records ↓
        </button>
      </Section>

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <GroupSliders
          groups={groups}
          headings={meta.groups.headings}
          points={points}
          shares={shares}
          inactive={matrix.inactive}
          onChange={(id, v) => setPoints((p) => ({ ...p, [id]: v }))}
        />
        <div className="flex flex-col gap-4 lg:sticky lg:top-16 lg:self-start">
          <SavePanel points={points} matrix={matrix} custom={custom} onLoad={(p) => update(p)} />
          <Card>
            <h2 className="text-lg font-semibold">Your budget</h2>
            <p className="text-[13px] text-ink-2">You spent {total.toFixed(0)} points; charts show them as shares of a 100-point budget, by heading.</p>
            {total === 0 ? (
              <p className="mt-3 text-[var(--warning)]" role="status">
                {Object.values(points).some((v) => v !== 0)
                  ? 'Market behavior alone can’t be scored: it is capped at 20% of a budget, so give another group some points.'
                  : 'Give at least one group some points.'}
              </p>
            ) : (
              <>
                {capped && (
                  <p className="mt-2 text-[13px] text-ink-2" role="status">
                    Market behavior is held at 20% of your budget (the most any approach may put on it), so its weight was reduced.
                  </p>
                )}
                <BudgetDonut rows={rows} />
                <ul className="mt-2 flex flex-col gap-1 text-[14px]">
                  {rows.map((r, i) => (
                    <li key={r.heading} className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2">
                        <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: rampColor(i, rows.length) }} />
                        {r.heading}
                      </span>
                      <span className="tabular">{r.share.toFixed(0)}%</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </div>
      </div>

      {context.length > 0 && (
        <p className="text-[13px] text-ink-3">
          Not here: {context.map((g) => g.name).join(', ')}. They are shown on each game as context and carry no weight in any line, yours included, until history shows they add something.
        </p>
      )}

      <HeldOut
        hide={hide}
        hiddenFrom={hiddenFrom}
        lastSeason={lastSeason}
        weights={weights}
        matrix={matrix}
        active={settledTotal}
        onHide={(on) => update(points, { hide: on ? '1' : null })}
      />

      {mine && (
        <div className={`flex flex-col gap-8 transition-opacity ${stale ? 'opacity-60' : ''}`} aria-busy={stale}>
          <Section title="How you would have done">
            <Headline mine={mine} baselines={baselines} />
          </Section>
          <SeasonByseason mine={mine} meta={meta} signed={settled} />
          <Aging mine={mine} />
          <Calibration mine={mine} />
          <ByContext mine={mine} />
          <Divergence mine={mine} />
          <Bets mine={mine} />
          <FitTowardYou
            weights={weights}
            matrix={matrix}
            maxSeason={maxSeason}
            meta={meta}
            onApply={(sh) => update(pointsFromWeights(sh, active))}
          />
        </div>
      )}

      <StartingPoints
        meta={meta}
        tracker={tracker.data}
        onStart={(id) => {
          update(pointsFromWeights(personaWeights(id, matrix), matrix.groups))
          document.getElementById('build-top')?.scrollIntoView?.({ behavior: scrollBehavior(), block: 'start' }) // absent in jsdom
        }}
      />
      <PersonaHistory meta={meta} />
      <SplitThisWeek meta={meta} />

      <FinePrint label="How your line is scored">
        <p>
          Your points become weights that add up to 1 (Market behavior is held to 20%). Each game's groups are the same numbers every approach is built from: each group's parts are weighed by a fit on past seasons only, the same for everyone. Your weights times those numbers give a lean, and a calibration fitted on every earlier season turns the lean into a win chance, so loud or quiet weights don't change how confident the line is, only what it leans on.
        </p>
        <p>
          Home field counts only at a real home game: at a neutral site it is zero, and so are the venue parts, as for the model and every starting point. Market behavior is line movement only (the Sharp's own reading also fades the public's side).
        </p>
        <p>
          The backtest runs 2005 to {lastSeason}, every season scored with what was known before it. Your saved line is scored on this season's games in your browser from the same inputs the model read at each lock. It is never locked, graded on the public tracker, or bet in the paper ledger, and nothing leaves this browser. A link shares the weights, not the line.
        </p>
      </FinePrint>
    </>
  )
}
