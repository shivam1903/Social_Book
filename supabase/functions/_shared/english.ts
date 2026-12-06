// English titles for Open Library works. Open Library often names a work by its original-language
// title ("O Alquimista", "Cien años de soledad"). Searching with lang=en returns, per work, its best
// English edition, whose title is what English readers know. Pure functions: shared by the Edge
// Functions and scripts/english-titles.ts.

export type EditionDoc = { title?: string; language?: string[] }

// Words that are common in other European languages' titles and rare in English ones.
const FOREIGN_WORDS = new Set(
  (
    'el los las la le les il gli lo der die das dem den des ein eine einen einem het een del della dei ' +
    'und och og et dos da em nos com para por pour avec sur dans une un uno una mit von ' +
    'zu im zum zur sobre con sin du au aux al sus su mi tu meu minha cien años vida noche amor'
  ).split(' '),
)

/** A title that may not be English: letters outside English, or several foreign function words. */
export function mayBeForeign(title: string): boolean {
  if (/[^ -~’‘“”–—…]/.test(title.normalize('NFC'))) return true
  const words = title.toLowerCase().match(/[a-z]+/g) ?? []
  const hits = words.filter((w) => FOREIGN_WORDS.has(w)).length
  // Short words that are also English ("do", "no", "a") only count as the first word: "O Alquimista".
  const first = words[0] ?? ''
  return hits >= 2 || (FOREIGN_WORDS.has(first) && first !== 'die') || ['o', 'os', 'y'].includes(first)
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/**
 * What to store for a work, given its best edition from a lang=en search.
 * - English edition with a different title, and the work's own title may be foreign: use the
 *   English title, keep the original.
 * - Editions with a language, none of them English, and a title that may be foreign: the book
 *   has no English edition, so hide it.
 */
export function englishTitle(
  workTitle: string,
  edition: EditionDoc | undefined,
): { title: string; original_title: string | null; foreign_only: boolean } {
  const same = { title: workTitle, original_title: null, foreign_only: false }
  if (!edition?.language?.length) return same
  const english = edition.language.includes('eng')
  if (english && edition.title && norm(edition.title) !== norm(workTitle) && mayBeForeign(workTitle))
    return { title: edition.title.trim(), original_title: workTitle, foreign_only: false }
  if (!english && mayBeForeign(workTitle)) return { ...same, foreign_only: true }
  return same
}
