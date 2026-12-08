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

    .replace(/^(his|her|the|a)\s+(the\s+)?/i, '')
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

// Edition `series` fields also name publisher lines ("Penguin classics"), collected works ("works
// of Robert Louis Stevenson") and translations ("Percy Jackson e os Olimpianos", "Kelisidi tan an").
// None of those is a story series in English.
const EDITION_LINE =
  /\b(editions?|edice|ed|collections?|collected|colecc\w*|colecci\w*|collana|bibliot\w*|library|classics?|classici|works|writings|plays|novels of|novels and tales|obras?|oe?uvres?|œuvres?|compl[eè]tes?|complete|bunko|zensh\w*|quan ji|cong shu|xi lie|xiao shuo|zuo pin|pin ji|xuan ji|tan an|ch[oŏ]njip|poche|presses?|penguin|pelican|oxford|cambridge|arden|folio|signet|bantam|lecture|livres?|reihe|band|bd|deel|buch|volumen|dl|readers?|i can read|standard novels|early english books|facsimiles?|variorum|teatro|th[ée]{1,2}[aâ]tre|theatre|canon|miscellany|science|selecci\w*|shakspere|shakespeare|nonesuch|testing|prompt)\b|--|\/|=|\d{4}|^[A-Z][a-z]+, [A-Z][a-z]+(\.|\s\s)/i
const FOREIGN =
  /\b(los|las|les|des|du|der|die|das|het|il|ve|os|und|och|delle|della|dei|degli|une|una|uno|el|et|da|do|dos|tagebuch|cr[oó]nicas|cronache|enqu[eê]tes|aventures?|trilogie|olimp\w*|jumeaux|magia|romanzo|libro|herosi|wojna|pierwsza|coll[eè]ge|kroniki|cinco|crep[uú]sculo)\b/i
// Edition series ending in a language ("Harry Potter Deutsch", "Harry Potter Urdu").
const LANGUAGE =
  /\s(english|deutsch|german|french|fran[cç]ais|spanish|espa[nñ]ol|italian|italiano|portuguese|portugu[eê]s|dutch|nederlands|polish|polski|russian|turkish|t[uü]rk[cç]e|arabic|urdu|hindi|bengali|marathi|tamil|telugu|gujarati|chinese|traditional chinese|simplified chinese|japanese|korean|swedish|norwegian|danish|finnish|greek|hebrew|czech|hungarian|romanian|vietnamese|thai|indonesian|latin|welsh|irish)\s*(edition|version|ed\.?)?\s*$/i
const NON_ASCII = /[^\t\n\r -~’–—]/

/** True for a publisher line, a collected edition or a translated series name. */
export function isEditionLine(name: string): boolean {
  return EDITION_LINE.test(name) || FOREIGN.test(name) || LANGUAGE.test(name) || NON_ASCII.test(name)
}
