import { useSyncExternalStore } from 'react'

/** True while the media query matches; re-renders when it flips. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => {}
      const mql = window.matchMedia(query)
      mql.addEventListener('change', onChange)
      return () => mql.removeEventListener('change', onChange)
    },
    () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false),
    () => false,
  )
}

/** The laptop breakpoint, matching Tailwind's `desk:` variant (1100px). */
export const useIsDesk = () => useMediaQuery('(min-width: 1100px)')

/** Small laptops and big tablets in landscape (900px up): an icon-only side rail, no bottom tabs. */
export const useIsMid = () => useMediaQuery('(min-width: 900px)')
