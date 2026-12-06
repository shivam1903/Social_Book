// The text a book is embedded from. Shared by the Edge Functions and scripts/embed-local.ts.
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
