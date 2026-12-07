export { youtubeId } from './youtube-id.ts'

/** Title + description via YouTube Data API (1 quota unit), or title only via oEmbed. */
export async function youtubeText(
  id: string,
): Promise<{ title: string; description: string; source: string }> {
  const key =
    Deno.env.get('YOUTUBE_API_KEY') ?? Deno.env.get('GOOGLE_BOOKS_API_KEY') ?? Deno.env.get('GOOGLE_API_KEY')
  if (key) {
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(id)}&key=${key}`,
      { signal: AbortSignal.timeout(10_000) },
    )
    if (res.ok) {
      const body = await res.json()
      const sn = body.items?.[0]?.snippet
      if (sn) return { title: sn.title ?? '', description: sn.description ?? '', source: 'data-api' }
    } else {
      // A key without YouTube Data API v3 enabled lands here: fall back to the title only.
      console.warn('youtube data api', res.status, (await res.text()).slice(0, 300))
    }
  }
  const res = await fetch(
    `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/shorts/${id}`)}`,
    { signal: AbortSignal.timeout(10_000) },
  )
  if (!res.ok) throw new Error(`video not found (${res.status})`)
  const o = await res.json()
  return { title: o.title ?? '', description: '', source: 'oembed' }
}
