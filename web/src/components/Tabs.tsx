/** URL-synced tabs (`?tab=<id>`), WAI-ARIA tabs pattern: roving tabindex, Left/Right/Home/End. Only the active panel renders. */
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { useScrollFade } from '../lib/useScrollFade'

export type TabDef = { id: string; label: ReactNode; content: ReactNode }

/** Setter for `?tab=` that replaces history (shared by Tabs and Tile links). */
// oxlint-disable-next-line react/only-export-components
export function useSetTab() {
  const [, setParams] = useSearchParams()
  return useCallback(
    (id: string) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.set('tab', id)
          return next
        },
        { replace: true, preventScrollReset: true },
      )
    },
    [setParams],
  )
}

/** The active tab id from `?tab=` (falling back to `defaultId` when missing or unknown) and its setter. */
// oxlint-disable-next-line react/only-export-components
export function useTabParam(defaultId: string, validIds: readonly string[]) {
  const [params] = useSearchParams()
  const setTab = useSetTab()
  const raw = params.get('tab')
  const active = raw != null && validIds.includes(raw) ? raw : defaultId
  return [active, setTab] as const
}

const HEADER = 56 // the site header, when it can't be measured

/**
 * The sticky header's height, kept current (the You bar can change it). Read after a frame so the
 * state isn't set inside the effect.
 */
function useHeaderHeight(on: boolean) {
  const [h, setH] = useState(HEADER)
  useEffect(() => {
    if (!on) return
    const el = document.querySelector('header')
    const read = () => setH(el?.getBoundingClientRect().height || HEADER)
    const raf = requestAnimationFrame(read)
    const ro = typeof ResizeObserver !== 'undefined' && el ? new ResizeObserver(read) : null
    if (ro && el) ro.observe(el)
    return () => {
      cancelAnimationFrame(raf)
      ro?.disconnect()
    }
  }, [on])
  return h
}

/**
 * `sticky` keeps the tab row under the site header while the panel scrolls (Austin, 2026-12-11), `offset`
 * px lower for a row already pinned there; picking a tab from far down brings the new panel's top into
 * view. `lead` sits before the tabs in the same row.
 */
export function Tabs({ tabs, default: defaultId, label, sticky = false, offset = 0, lead }: { tabs: TabDef[]; default?: string; label?: string; sticky?: boolean; offset?: number; lead?: ReactNode }) {
  const base = useId()
  const ids = tabs.map((t) => t.id)
  const [active, setTab] = useTabParam(defaultId && ids.includes(defaultId) ? defaultId : (ids[0] ?? ''), ids)
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  const current = tabs.find((t) => t.id === active)
  const top = useHeaderHeight(sticky) + offset
  const anchor = useRef<HTMLDivElement>(null)
  /** Select a tab; when the row is stuck, scroll back so the new panel starts just under it. */
  const select = (id: string) => {
    setTab(id)
    const y = anchor.current?.getBoundingClientRect().top
    if (sticky && y != null && y < top) window.scrollTo({ top: y + window.scrollY - top })
  }

  // On a phone the tab strip scrolls sideways: keep the active tab in view (a ?tab= link can name one off-screen).
  useEffect(() => {
    const tab = refs.current[active]
    const box = tab?.parentElement?.parentElement
    if (!tab || !box) return
    // scroll the strip itself, not the page: scrollIntoView would also move the page when the strip is off-screen
    const left = tab.offsetLeft
    const right = left + tab.offsetWidth
    if (left < box.scrollLeft) box.scrollLeft = left
    else if (right > box.scrollLeft + box.clientWidth) box.scrollLeft = right - box.clientWidth
  }, [active])

  // on a phone the row scrolls: fade the edge that has more, and keep the active tab in view
  const { ref: fadeRef, style: fadeStyle } = useScrollFade<HTMLDivElement>(active, '[aria-selected="true"]')

  function onKey(e: KeyboardEvent) {
    const i = ids.indexOf(active)
    let n = -1
    if (e.key === 'ArrowRight') n = (i + 1) % ids.length
    else if (e.key === 'ArrowLeft') n = (i - 1 + ids.length) % ids.length
    else if (e.key === 'Home') n = 0
    else if (e.key === 'End') n = ids.length - 1
    if (n < 0) return
    e.preventDefault()
    select(ids[n])
    refs.current[ids[n]]?.focus()
  }

  return (
    <div>
      <div ref={anchor} aria-hidden />
      <div
        data-testid={sticky ? 'sticky-tabs' : undefined}
        className={sticky ? 'sticky z-[9] -mx-4 flex items-stretch gap-2 bg-surface-0/95 px-4 backdrop-blur sm:-mx-6 sm:px-6' : 'flex items-stretch gap-2'}
        style={sticky ? { top } : undefined}
      >
      {lead && <div className="flex shrink-0 items-center border-b border-line">{lead}</div>}
      <div ref={fadeRef} style={fadeStyle} className="relative min-w-0 flex-1 overflow-x-auto border-b border-line">
        <div role="tablist" aria-label={label} onKeyDown={onKey} className="flex min-w-max gap-1">
          {tabs.map((t) => {
            const on = t.id === active
            return (
              <button
                key={t.id}
                ref={(el) => {
                  refs.current[t.id] = el
                }}
                type="button"
                role="tab"
                data-tab-id={t.id}
                id={`${base}-tab-${t.id}`}
                aria-selected={on}
                aria-controls={`${base}-panel-${t.id}`}
                tabIndex={on ? 0 : -1}
                onClick={() => select(t.id)}
                className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-[14px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${on ? 'border-[var(--accent)] font-medium text-ink' : 'border-transparent text-ink-2 hover:text-ink'}`}
              >
                {t.label}
              </button>
            )
          })}
        </div>
      </div>
      </div>
      {current && (
        <div key={current.id} role="tabpanel" id={`${base}-panel-${current.id}`} aria-labelledby={`${base}-tab-${current.id}`} tabIndex={0} className="tab-panel-in scroll-mt-32 pt-5 focus-visible:outline-none">
          {current.content}
        </div>
      )}
    </div>
  )
}
