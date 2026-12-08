// Removes every sample reader and everything they made (shelves, logs, posts, quotes, lists,
// tags, recs, follows, cheers, comments). Deleting the auth user cascades through profiles.
// A sample reader is a profile with is_demo = true AND an email @demo.socialbook.invalid, so a
// real account can never match.
//
// Dry run (lists who would go):  node --env-file=.env.local scripts/delete-demo.ts
// Delete:                        node --env-file=.env.local scripts/delete-demo.ts --yes
// Just one:                      ... --yes --only kavya_turns_pages
import { createClient } from '@supabase/supabase-js'

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
})
const DOMAIN = '@demo.socialbook.invalid'
const go = process.argv.includes('--yes')
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : undefined

const { data: flagged, error } = await db.from('profiles').select('id,username').eq('is_demo', true)
if (error) throw error
const targets: { id: string; username: string }[] = []
for (const p of (flagged ?? []).filter((x) => !only || x.username === only)) {
  const { data } = await db.auth.admin.getUserById(p.id)
  if (data.user?.email?.endsWith(DOMAIN)) targets.push(p)
  else console.log(`  skipped @${p.username}: flagged but not a ${DOMAIN} account`)
}
console.log(`${targets.length} sample readers: ${targets.map((t) => '@' + t.username).join(', ')}`)
if (!go) {
  console.log('Dry run. Add --yes to delete them.')
  process.exit(0)
}
for (const t of targets) {
  const { error: e } = await db.auth.admin.deleteUser(t.id)
  if (e) throw e
  console.log(`  deleted @${t.username}`)
  await new Promise((r) => setTimeout(r, 300))
}
// Real readers' streaks and stats don't depend on sample readers, so nothing else to fix.
console.log('Done.')
