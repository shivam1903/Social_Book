// gte-small runs inside the Edge Runtime: no API key, 384 dimensions.
// deno-lint-ignore no-explicit-any
const session = new (globalThis as any).Supabase.ai.Session('gte-small')

export { bookText, type EmbeddableBook } from './embed-text.ts'

export async function embed(text: string): Promise<number[]> {
  const out = await session.run(text, { mean_pool: true, normalize: true })
  return Array.from(out as ArrayLike<number>)
}

export function toPgVector(v: number[]): string {
  return `[${v.join(',')}]`
}
