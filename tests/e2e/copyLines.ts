import { lines } from '../../src/copy.ts'

export { lines }

/** Matches any one of a spot's rotating lines, so tests don't depend on the random pick. */
export function anyLine(options: readonly string[]): RegExp {
  return new RegExp(options.map((o) => o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'))
}
