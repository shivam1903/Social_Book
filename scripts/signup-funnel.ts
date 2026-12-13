// Prints the signup funnel (counts only, no personal data) for real readers.
// Usage: node --env-file=.env.local scripts/signup-funnel.ts [since-date, e.g. 2026-12-12]
import { createClient } from '@supabase/supabase-js'

const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
})
const since = process.argv[2] ? new Date(process.argv[2]).toISOString() : null
const { data, error } = await sb.rpc('signup_funnel', { p_since: since })
if (error) throw error
const rows = data as { step_order: number; step: string; readers: number }[]
const top = rows[0]?.readers || 1
console.log(`Signup funnel${since ? ` since ${process.argv[2]}` : ''}\n`)
for (const r of rows)
  console.log(`${r.step.padEnd(32)} ${String(r.readers).padStart(5)}  ${Math.round((100 * r.readers) / top)}%`)
