// Wikidata lookups for book series: a work's series (through its Open Library ID, P648), a series
// by name, and a series' volumes (P179 with the place in P1545).

type Binding = Record<string, { value: string } | undefined>

const UA = Deno.env.get('OPENLIBRARY_USER_AGENT') ?? 'SocialBook/0.1 (book app; series lookups)'
const qidOf = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1)

/** Publisher lines, editorial collections and anthologies: not story series. */
export const NOT_STORY_SERIES = new Set(['Q1700470', 'Q2116590', 'Q19828316', 'Q105420'])

async function sparql(query: string, timeoutMs = 25_000): Promise<Binding[]> {
  const res = await fetch('https://query.wikidata.org/sparql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/sparql-results+json',
      'User-Agent': UA,
    },
    body: new URLSearchParams({ query }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) throw new Error(`wikidata ${res.status}`)
  return ((await res.json()) as { results: { bindings: Binding[] } }).results.bindings
}

/** Open Library work ids ('OL45804W') -> the Wikidata series each belongs to. */
export async function seriesOfWorks(olIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>()
  if (!olIds.length) return out
  const values = olIds.map((o) => JSON.stringify(o)).join(' ')
  const rows = await sparql(
    `SELECT DISTINCT ?ol ?s WHERE { VALUES ?ol { ${values} } ?b wdt:P648 ?ol ; wdt:P179 ?s . }`,
  )
  for (const r of rows) {
    const ol = r.ol!.value
    out.set(ol, [...(out.get(ol) ?? []), qidOf(r.s!.value)])
  }
  return out
}

/** Items named like `name` that at least two works list as their series. */
export async function seriesByName(name: string): Promise<string[]> {
  const params = new URLSearchParams({
    action: 'wbsearchentities',
    search: name,
    language: 'en',
    type: 'item',
    limit: '7',
    format: 'json',
  })
  const res = await fetch(`https://www.wikidata.org/w/api.php?${params}`, {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) throw new Error(`wikidata search ${res.status}`)
  const ids = ((await res.json()) as { search?: { id: string }[] }).search?.map((s) => s.id) ?? []
  if (!ids.length) return []
  const rows =
    await sparql(`SELECT ?s (COUNT(?b) AS ?n) WHERE { VALUES ?s { ${ids.map((i) => `wd:${i}`).join(' ')} }
    ?b wdt:P179 ?s . } GROUP BY ?s`)
  const n = new Map(rows.map((r) => [qidOf(r.s!.value), Number(r.n!.value)]))
  return ids.filter((i) => (n.get(i) ?? 0) >= 2)
}

export type WikiVolume = {
  item: string
  ol: string | null
  ord: string | null
  title: string | null
  year: number | null
}
export type WikiSeries = {
  qid: string
  name: string
  alt: string[]
  types: string[]
  authorOl: string[]
  authorName: string | null
  volumes: WikiVolume[]
}

export async function seriesInfo(qid: string): Promise<WikiSeries | null> {
  const head = await sparql(`SELECT ?label (LANG(?label) AS ?lang) ?alt ?type ?aol ?aname WHERE {
    VALUES ?s { wd:${qid} }
    OPTIONAL { ?s rdfs:label ?label FILTER(LANG(?label) IN ("en", "mul", "en-gb", "en-us")) }
    OPTIONAL { ?s skos:altLabel ?alt FILTER(LANG(?alt) = "en") }
    OPTIONAL { ?s wdt:P31 ?type }
    OPTIONAL { ?s wdt:P50 ?a . OPTIONAL { ?a wdt:P648 ?aol } OPTIONAL { ?a rdfs:label ?aname FILTER(LANG(?aname) IN ("en", "mul")) } } }`)
  const rank = ['en', 'mul', 'en-gb', 'en-us']
  const labels = head
    .filter((r) => r.label)
    .sort((a, b) => rank.indexOf(a.lang!.value) - rank.indexOf(b.lang!.value))
  const name = labels[0]?.label?.value
  if (!name) return null
  const uniq = (xs: (string | undefined)[]) => [...new Set(xs.filter((x): x is string => Boolean(x)))]
  const vols = await sparql(`SELECT ?b ?ol ?ord ?date ?bl WHERE {
    ?b p:P179 ?st . ?st ps:P179 wd:${qid} .
    OPTIONAL { ?st pq:P1545 ?ord }
    OPTIONAL { ?b wdt:P648 ?ol }
    OPTIONAL { ?b wdt:P577 ?date }
    OPTIONAL { ?b rdfs:label ?bl FILTER(LANG(?bl) = "en") } }`)
  const byItem = new Map<string, WikiVolume>()
  for (const r of vols) {
    const item = qidOf(r.b!.value)
    const v = byItem.get(item) ?? { item, ol: null, ord: null, title: null, year: null }
    v.ol ??= r.ol?.value ?? null
    v.ord ??= r.ord?.value ?? null
    v.title ??= r.bl?.value ?? null
    const y = Number(r.date?.value.slice(0, 4))
    if (y && (!v.year || y < v.year)) v.year = y
    byItem.set(item, v)
  }
  return {
    qid,
    name,
    alt: uniq(head.map((r) => r.alt?.value)).filter((a) => a !== name),
    types: uniq(head.map((r) => (r.type ? qidOf(r.type.value) : undefined))),
    authorOl: uniq(head.map((r) => r.aol?.value)),
    authorName: head.find((r) => r.aname)?.aname?.value ?? null,
    volumes: [...byItem.values()],
  }
}
