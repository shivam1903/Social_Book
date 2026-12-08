import type { CSSProperties } from 'react'

const COLOURS = ['#c8f169', '#ff7a59', '#3dd68c', '#ffd84a', '#6aa8ff', '#c39bff']

/** 40 small pieces that fall for about 1.2 s, then stop. Hidden from screen readers. */
export function Confetti() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      {Array.from({ length: 40 }, (_, i) => {
        const style = {
          left: `${(i * 37) % 100}%`,
          background: COLOURS[i % COLOURS.length],
          top: `${-12 - ((i * 29) % 160)}px`,
          animationDelay: `${(i % 8) * 40}ms`,
          animationDuration: `${1000 + ((i * 61) % 500)}ms`,
          '--drift': `${((i * 53) % 120) - 60}px`,
          '--spin': `${((i * 97) % 720) - 360}deg`,
        } as CSSProperties
        return <span key={i} className="confetti-piece" style={style} />
      })}
    </div>
  )
}
