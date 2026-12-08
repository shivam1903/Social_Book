import type { ReactNode } from 'react'

/** A rounded lime block behind one or two key words. At most one per screen. */
export function Highlight({ children }: { children: ReactNode }) {
  return (
    <mark className="box-decoration-clone rounded-md bg-lime px-1.5 text-ink [-webkit-box-decoration-break:clone]">
      {children}
    </mark>
  )
}
