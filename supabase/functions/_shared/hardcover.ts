// Hardcover (hardcover.app) GraphQL API: series and their volumes in order. Only facts about
// books, editions, series and authors are read (no ratings, reviews, reader counts or lists), and
// cover images are not used. Its limit is 60 requests a minute, so calls are spaced 1.1 s apart.

import { type Entry, type HcSeries, pickVolumes } from './hardcover-volumes.ts'
export { cleanTitle, type HcSeries, type HcVolume, pickVolumes } from './hardcover-volumes.ts'

const API = 'https://api.hardcover.app/v1/graphql'
let next = 0

export function hardcoverToken(): string | null {
  const t = Deno.env.get('HARDCOVER_TOKEN')?.trim()
  if (!t) return null
  return /^bearer /i.test(t) ? t : `Bearer ${t}`
}

async function gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const token = hardcoverToken()
  if (!token) throw new Error('HARDCOVER_TOKEN is not set')
  const slot = Math.max(Date.now(), next)
  next = slot + 1100
  if (slot > Date.now()) await new Promise((r) => setTimeout(r, slot - Date.now()))
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', authorization: token, 'User-Agent': 'SocialBook/0.1' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new Error(`hardcover ${res.status}`)
  const body = (await res.json()) as { data?: T; errors?: { message: string }[] }
  if (body.errors?.length) throw new Error(`hardcover: ${body.errors[0].message}`)
  return body.data as T
}

export type HcSeriesHit = {
  id: number
  name: string
  author: string | null
  books: string[]
  primary: number
}

/** Series whose name matches, best first. */
export async function searchSeries(name: string, perPage = 5): Promise<HcSeriesHit[]> {
  type Doc = {
    id: string
    name: string
    author_name?: string
    books?: string[]
    primary_books_count?: number
  }
  const data = await gql<{ search: { results: { hits?: { document: Doc }[] } } }>(
    `query ($q: String!, $n: Int!) { search(query: $q, query_type: "Series", per_page: $n) { results } }`,
    { q: name, n: perPage },
  )
  return (data.search.results.hits ?? []).map(({ document: d }) => ({
    id: Number(d.id),
    name: d.name,
    author: d.author_name ?? null,
    books: d.books ?? [],
    primary: d.primary_books_count ?? 0,
  }))
}

/** The series a book is in, found by its title and author. */
export async function seriesOfBook(title: string, author?: string): Promise<number[]> {
  type Doc = { id: string; title: string; author_names?: string[]; series_names?: string[] }
  const data = await gql<{ search: { results: { hits?: { document: Doc }[] } } }>(
    `query ($q: String!) { search(query: $q, query_type: "Book", per_page: 5) { results } }`,
    { q: author ? `${title} ${author}` : title },
  )
  const ids = (data.search.results.hits ?? []).map((h) => Number(h.document.id)).slice(0, 3)
  if (!ids.length) return []
  const rows = await gql<{ book_series: { series_id: number; book_id: number }[] }>(
    `query ($ids: [Int!]) { book_series(where: {book_id: {_in: $ids}}) { series_id book_id } }`,
    { ids },
  )
  // Series of the best-matching book first.
  return [
    ...new Set(ids.flatMap((b) => rows.book_series.filter((r) => r.book_id === b).map((r) => r.series_id))),
  ]
}

export async function seriesVolumes(id: number): Promise<HcSeries | null> {
  type S = {
    id: number
    name: string
    is_completed: boolean | null
    author: { id: number; name: string } | null
    book_series: Entry[]
  }
  const data = await gql<{ series: S[] }>(
    `query ($id: Int!) { series(where: {id: {_eq: $id}}) { id name is_completed author { id name }
      book_series(order_by: {position: asc}, limit: 400) { position featured
        book { id title canonical_id compilation book_category_id release_year
          default_physical_edition { isbn_13 language { code3 } }
          contributions(limit: 3) { author { name } } } } } }`,
    { id },
  )
  const s = data.series[0]
  if (!s) return null
  return {
    id: s.id,
    name: s.name,
    author: s.author?.name ?? null,
    authorId: s.author?.id ?? null,
    completed: s.is_completed,
    volumes: pickVolumes(s.book_series),
  }
}
