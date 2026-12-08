import { useQueryClient } from '@tanstack/react-query'
import { ArrowDown, Check, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { cn } from '@/lib/utils'

/** How far (px, after damping) a pull must go before letting go refreshes. */
export const PULL_THRESHOLD = 64
const MAX_PULL = 96

/** Finger travel to indicator travel: resists more the further you pull. */
export function dampPull(dy: number): number {
  if (dy <= 0) return 0
  return Math.min(MAX_PULL, dy * 0.5)
}

type Phase = 'idle' | 'pulling' | 'refreshing' | 'done'

/**
 * Pull down at the top of the page to refresh: a spinner follows your finger, says when
 * letting go will refresh, spins while every query on screen reloads, then shows "Updated".
 * The page scrolls inside `scroller`, so the browser's own pull-to-refresh can't do this.
 */
export function PullToRefresh({
  scroller,
  children,
}: {
  scroller: RefObject<HTMLElement | null>
  children: ReactNode
}) {
  const qc = useQueryClient()
  const [pull, setPull] = useState(0)
  const [phase, setPhase] = useState<Phase>('idle')
  const start = useRef<{ x: number; y: number } | null>(null)
  const pullRef = useRef(0)
  const decided = useRef(false)
  const phaseRef = useRef<Phase>('idle')
  phaseRef.current = phase

  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const set = (v: number) => {
      pullRef.current = v
      setPull(v)
    }
    // Momentum scrolling on phones can leave the top at a fraction of a pixel.
    const atTop = () => el.scrollTop <= 1
    const onStart = (e: TouchEvent) => {
      if (phaseRef.current === 'refreshing' || !atTop() || e.touches.length !== 1) return
      start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
      decided.current = false
    }
    const onMove = (e: TouchEvent) => {
      if (!start.current) return
      const dy = e.touches[0].clientY - start.current.y
      const dx = e.touches[0].clientX - start.current.x
      // A real finger wobbles a few pixels first: decide whether this is a pull only once it
      // has moved 10px, then ignore sideways swipes (carousels) and scrolling up.
      if (!decided.current) {
        if (Math.hypot(dx, dy) < 10) return
        decided.current = true
        if (dy <= 0 || Math.abs(dx) > dy || !atTop()) {
          start.current = null
          return
        }
      }
      if (dy <= 0) {
        if (pullRef.current) set(0)
        setPhase('idle')
        return
      }
      if (e.cancelable) e.preventDefault()
      setPhase('pulling')
      set(dampPull(dy - 10))
    }
    const onEnd = async () => {
      if (!start.current) return
      start.current = null
      if (pullRef.current < PULL_THRESHOLD) {
        set(0)
        setPhase('idle')
        return
      }
      setPhase('refreshing')
      set(PULL_THRESHOLD * 0.75)
      const minSpin = new Promise((r) => setTimeout(r, 600))
      await Promise.allSettled([
        qc.refetchQueries({ type: 'active' }),
        navigator.serviceWorker?.getRegistration().then((r) => r?.update()),
        minSpin,
      ])
      setPhase('done')
      setTimeout(() => {
        set(0)
        setPhase('idle')
      }, 700)
    }
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onEnd)
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
    }
  }, [qc, scroller])

  const ready = pull >= PULL_THRESHOLD
  const label =
    phase === 'refreshing'
      ? 'Refreshing…'
      : phase === 'done'
        ? 'Updated'
        : ready
          ? 'Let go to refresh'
          : 'Pull to refresh'
  return (
    <>
      <div
        aria-live="polite"
        data-testid="pull-indicator"
        className={cn(
          'pointer-events-none flex items-end justify-center overflow-hidden text-xs font-medium text-stone-600',
          phase === 'idle' || phase === 'pulling' ? '' : 'transition-[height] duration-200',
        )}
        style={{ height: pull }}
      >
        {pull > 8 && (
          <span className="mb-2 flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 shadow-sm ring-1 ring-stone-200">
            {phase === 'refreshing' ? (
              <RefreshCw className="size-4 animate-spin text-brand-600" aria-hidden />
            ) : phase === 'done' ? (
              <Check className="size-4 text-brand-600" aria-hidden />
            ) : (
              <ArrowDown
                className={cn('size-4 text-brand-600 transition-transform', ready && 'rotate-180')}
                aria-hidden
              />
            )}
            {label}
          </span>
        )}
      </div>
      {children}
    </>
  )
}
