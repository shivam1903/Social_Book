/**
 * Publisher blurbs often carry prize banners, pull quotes, hashtags and a "PRAISE FOR" section.
 * Keep the story, drop the marketing.
 */
const PRAISE =
  /\s(?:PRAISE FOR|Praise for|ADVANCE PRAISE|Advance praise|PRAISE\b|Praise\b(?=\s*[:'"‘“])|What (?:readers|critics|people) (?:are saying|say)|Acclaim for|ACCLAIM FOR|Reviews?:)/

// An all-caps banner: three or more capitalised words, ending before ordinary text.
const BANNER =
  /^\s*(?:[A-Z0-9][A-Z0-9'’&!,.:#-]*\s+){2,}[A-Z0-9][A-Z0-9'’&!,.:#-]*(?=\s+['"‘“]|\s+[A-Z]?[a-z]|\s*$)/
// A pull quote and its source: 'A quietly profound tour de force' Guardian
const PULL_QUOTE = /^\s*['"‘“][^'"’”]{3,200}['"’”]\s*(?:[-–—]\s*)?[A-Z][\w.&’']*(?:\s+[A-Z]{2,}[\w.&’']*)*/

export function cleanDescription(raw: string): string {
  let t = raw
    .replace(/\*{1,2}/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  const cut = t.search(PRAISE)
  if (cut > 80) t = t.slice(0, cut)
  for (let i = 0; i < 6; i++) {
    const before = t
    t = t.replace(BANNER, '').replace(PULL_QUOTE, '').trim()
    if (t === before) break
  }
  t = t
    .replace(/(^|\s)#[\p{L}\d_]+/gu, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
  // Never clean a blurb down to nothing.
  return t.length >= 40 ? t : raw.replace(/\*{1,2}/g, '').trim()
}
