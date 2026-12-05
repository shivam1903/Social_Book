/** A small shelf of book spines: the sign-in page's one decorative moment. */
const SPINES = [
  { w: 22, h: 92, bg: '#1e5a43', band: '#e9a23b' },
  { w: 30, h: 108, bg: '#283029', band: '#c3c8bc' },
  { w: 18, h: 84, bg: '#e9a23b', band: '#1e5a43' },
  { w: 26, h: 116, bg: '#abd5bf', band: '#1e5a43' },
  { w: 34, h: 100, bg: '#17473a', band: '#f3c76f' },
  { w: 20, h: 88, bg: '#dcdfd6', band: '#535b52' },
  { w: 28, h: 112, bg: '#b8741a', band: '#fcefd6' },
  { w: 24, h: 96, bg: '#2f7a58', band: '#fcefd6' },
]

export function ShelfArt() {
  return (
    <div aria-hidden className="mx-auto flex w-fit flex-col items-center">
      <div className="flex items-end gap-1">
        {SPINES.map((s, i) => (
          <div
            key={i}
            className="relative rounded-[3px] motion-safe:animate-[spine-rise_600ms_ease-out_both]"
            style={{
              width: s.w,
              height: s.h,
              background: s.bg,
              animationDelay: `${i * 60}ms`,
              // The last book leans on its neighbour.
              transform: i === SPINES.length - 1 ? 'rotate(8deg) translateX(6px)' : undefined,
              transformOrigin: 'bottom left',
            }}
          >
            <span className="absolute inset-x-0 top-3 h-1.5" style={{ background: s.band }} />
            <span className="absolute inset-x-0 bottom-4 h-1" style={{ background: s.band, opacity: 0.7 }} />
          </div>
        ))}
      </div>
      <div className="h-2 w-[calc(100%+2.5rem)] rounded-full bg-stone-300" />
    </div>
  )
}
