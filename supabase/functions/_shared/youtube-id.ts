/** Video id from youtube.com/shorts/ID, watch?v=ID, youtu.be/ID or embed/ID. */
export function youtubeId(raw: string): string | null {
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    return null
  }
  const host = u.hostname.replace(/^www\.|^m\./, '')
  if (host === 'youtu.be') return u.pathname.slice(1).split('/')[0] || null
  if (host !== 'youtube.com' && host !== 'music.youtube.com') return null
  if (u.pathname === '/watch') return u.searchParams.get('v')
  const m = u.pathname.match(/^\/(shorts|embed|live)\/([\w-]{6,})/)
  return m ? m[2] : null
}
