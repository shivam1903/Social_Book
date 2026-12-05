// gte-small runs inside the Edge Runtime: no API key, 384 dimensions.
// deno-lint-ignore no-explicit-any
const session = new (globalThis as any).Supabase.ai.Session('gte-small')

export type EmbeddableBook = {
  title: string
  authors?: string[] | null
  subjects?: string[] | null
  description?: string | null
}

export function bookText(b: EmbeddableBook): string {
  const parts = [
    b.title,
    (b.authors ?? []).join(', '),
    (b.subjects ?? []).slice(0, 15).join(', '),
    b.description ?? '',
  ].filter(Boolean)
  // gte-small reads at most 512 tokens; ~350 words keeps us safely under.
  return parts.join('. ').split(/\s+/).slice(0, 350).join(' ')
}

export async function embed(text: string): Promise<number[]> {
  const out = await session.run(text, { mean_pool: true, normalize: true })
  return Array.from(out as ArrayLike<number>)
}

export function toPgVector(v: number[]): string {
  return `[${v.join(',')}]`
}
