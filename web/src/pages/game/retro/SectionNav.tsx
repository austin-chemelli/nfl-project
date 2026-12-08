/**
 * Where you are on a long retro (Austin, 2026-12-08): one row of section names that sticks under
 * the pinned result, the current section highlighted as you scroll, a tap or click jumping to it.
 * On a phone the row scrolls sideways and keeps the current name in view. Only sections that
 * rendered are listed. Motion: smooth scrolling only without `prefers-reduced-motion` (ADR 0020).
 */
import { useEffect, useRef, useState } from 'react'

export type NavItem = { id: string; label: string }

const HEADER = 56 // the site header, when it can't be measured
const PINNED = 36 // the pinned result line (`Condensed`, h-9) above this row
const ROW = 40

export function SectionNav({ items }: { items: NavItem[] }) {
  const [present, setPresent] = useState<NavItem[]>([])
  const [active, setActive] = useState<string | null>(null)
  const [top, setTop] = useState(HEADER + PINNED)
  const row = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const header = document.querySelector('header')?.getBoundingClientRect().height || HEADER
    // an anchor whose section rendered nothing is empty: not listed
    const found = items.filter((it) => (document.getElementById(it.id)?.childElementCount ?? 0) > 0)
    // after this frame, so the row doesn't re-render inside the effect
    const raf = requestAnimationFrame(() => {
      setTop(header + PINNED)
      setPresent(found)
    })
    if (typeof IntersectionObserver === 'undefined' || found.length === 0) return () => cancelAnimationFrame(raf)
    // a section is current once its top passes just under the sticky rows
    const offset = header + PINNED + ROW + 8
    const seen = new Map<string, boolean>()
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting)
        const current = found.find((it) => seen.get(it.id))
        if (current) setActive(current.id)
      },
      { rootMargin: `-${offset}px 0px -55% 0px` },
    )
    for (const it of found) io.observe(document.getElementById(it.id)!)
    return () => {
      cancelAnimationFrame(raf)
      io.disconnect()
    }
  }, [items])

  // keep the current name visible in a row that scrolls sideways
  useEffect(() => {
    if (!active || !row.current) return
    const r = row.current
    const chip = r.querySelector<HTMLElement>(`[data-nav="${active}"]`)
    if (!chip) return
    // only the row moves sideways; scrollIntoView could nudge the page
    if (chip.offsetLeft < r.scrollLeft || chip.offsetLeft + chip.offsetWidth > r.scrollLeft + r.clientWidth) {
      r.scrollTo?.({ left: chip.offsetLeft - 16 })
    }
  }, [active])

  if (present.length < 2) return null
  const go = (id: string) => {
    const el = document.getElementById(id)
    if (!el) return
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - (top + ROW + 4), behavior: reduce ? 'auto' : 'smooth' })
    setActive(id)
  }
  return (
    <nav aria-label="Sections of the retro" className="sticky z-[9] -mx-4 border-b border-line bg-surface-1/95 px-4 backdrop-blur sm:-mx-6 sm:px-6" style={{ top }} data-testid="section-nav">
      <div ref={row} className="flex h-10 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {present.map((it) => {
          const on = it.id === active
          return (
            <button
              key={it.id}
              type="button"
              data-nav={it.id}
              aria-current={on ? 'location' : undefined}
              onClick={() => go(it.id)}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[13px] transition-colors duration-[var(--dur-fast)] ${on ? 'bg-accent/15 font-semibold text-ink' : 'text-ink-3 hover:text-ink'}`}
            >
              {it.label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
