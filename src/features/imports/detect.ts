export type LinkKind = 'youtube' | 'instagram' | 'tiktok' | 'other' | 'invalid'

export function classifyLink(raw: string): LinkKind {
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    return 'invalid'
  }
  const h = u.hostname.replace(/^(www|m)\./, '')
  if (h === 'youtu.be' || h.endsWith('youtube.com')) return 'youtube'
  if (h.endsWith('instagram.com')) return 'instagram'
  if (h.endsWith('tiktok.com')) return 'tiktok'
  return 'other'
}

/** Pulls the first http(s) URL out of shared text ("Check this out https://..."). */
export function firstUrl(text: string | null | undefined): string | null {
  const m = text?.match(/https?:\/\/\S+/)
  return m ? m[0].replace(/[).,]+$/, '') : null
}

export function fitLabel(fit: number | null): string {
  if (fit === null) return 'Fit unknown'
  if (fit >= 60) return 'Fits you'
  if (fit >= 35) return 'Maybe'
  return 'Not your style'
}
