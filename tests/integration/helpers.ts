// Integration helpers: run against the linked Supabase project with
// `node --env-file=.env.local`. Uses the secret key only to create and
// delete throwaway test users; it never ships to the browser.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL!
const publishable = process.env.SUPABASE_PUBLISHABLE_KEY!
const secret = process.env.SUPABASE_SECRET_KEY!

export const admin = createClient(url, secret, { auth: { persistSession: false } })

export type TestUser = { id: string; email: string; client: SupabaseClient }

export async function createTestUser(tag: string): Promise<TestUser> {
  const email = `test-${tag}-${Date.now()}@example.com`
  const password = `pw-${crypto.randomUUID()}`
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  const client = createClient(url, publishable, { auth: { persistSession: false } })
  const signIn = await client.auth.signInWithPassword({ email, password })
  if (signIn.error) throw signIn.error
  return { id: data.user.id, email, client }
}

export async function deleteTestUsers(users: TestUser[]) {
  for (const u of users) await admin.auth.admin.deleteUser(u.id)
}

let failures = 0
export function check(name: string, ok: boolean, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures++
}
export function done() {
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed')
  process.exitCode = failures ? 1 : 0
}
