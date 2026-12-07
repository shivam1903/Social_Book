// POST {handle} -> {exists: true | false | null}: does this X account exist? A best-effort
// typo check for Edit profile. X answers a missing profile with 404; anything else (blocked,
// rate limited, a login wall) is "can't tell" (null), and the app then just asks the reader
// to open the link and look. Only the public handle the reader typed is sent to X.
import { corsHeaders, json } from '../_shared/cors.ts'
import { userClient } from '../_shared/db.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const { data: auth } = await userClient(req).auth.getUser()
  if (!auth.user) return json({ error: 'Your session ended. Sign in again to keep reading.' }, 401)
  const body = await req.json().catch(() => ({}))
  const handle = String(body.handle ?? '')
  if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) return json({ exists: false })
  try {
    const res = await fetch(`https://x.com/${handle}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SocialBook link check)' },
      redirect: 'manual',
      signal: AbortSignal.timeout(6000),
    })
    await res.body?.cancel()
    return json({ exists: res.status === 404 ? false : res.status === 200 ? true : null })
  } catch {
    return json({ exists: null })
  }
})
