// Series names and numbers from Open Library edition `series` strings. Pure functions, used by
// scripts/series-from-editions.ts and its tests.

/**
 * "William Warwick novel ; 3" -> { name: 'William Warwick', n: 3 }. Returns null without a
 * number: an edition that only names the series doesn't place the book.
 */
export function parseSeries(raw: string): { name: string; n: number } | null {
  let s = raw
    .replace(/\s+/g, ' ')
    .replace(/[()[\]]/g, ' ')
    .trim()
  // "Name ; 3", "Name, #3", "Name v. 2", "Name (2)" ...
  const tail = s.match(
    /^(.*?)(?:[;,:.\-–—#]|\s)\s*(?:(?:v|vol|volume|bk|book|no|nr|number|pt|part|tome|t)\.?\s*)?#?\s*(\d{1,3}(?:\.\d)?)\s*\.?$/i,
  )
  // ... or "Book 2 of the Name".
  const head = s.match(/^(?:book|bk|vol|volume|no)\.?\s*(\d{1,3})\s*(?:of|in|[:;,\-–—])\s*(?:the\s+)?(.*)$/i)
  const [name, num] = tail ? [tail[1], tail[2]] : head ? [head[2], head[1]] : [null, null]
  if (!name || !num) return null
  s = name
    .replace(/[;,:.\-–—#\s]+$/g, '')
    .replace(
      /\b(novels?|series|saga|books?|mysteries|mystery|thrillers?|thriller|sequence|trilogy|chronicles?)$/i,
      (w) => (/^(chronicles?|trilogy|saga)$/i.test(w) ? w : ''),
    )
    .replace(/^(the|a)\s+/i, '')
    .trim()
  const n = Number(num)
  if (!s || s.length < 3 || !n || n > 300) return null
  return { name: s, n }
}

export const seriesKey = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/^(the )/, '')
    .replace(/ (series|books|novels|saga|sequence|chronicles|chronicle|trilogy)$/, '')
    .trim()
