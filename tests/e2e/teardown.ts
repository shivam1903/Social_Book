import { createClient } from '@supabase/supabase-js'

/** Deletes the throwaway test-*@example.com users the e2e tests create, so they don't show up as real readers. */
export default async function teardown() {
  const url = process.env.SUPABASE_URL
  const secret = process.env.SUPABASE_SECRET_KEY
  if (!url || !secret) return
  const admin = createClient(url, secret, { auth: { persistSession: false } })
  for (let page = 1; page < 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    if (error || !data.users.length) break
    for (const u of data.users)
      if (/^test-[\w-]+@example\.com$/.test(u.email ?? '')) await admin.auth.admin.deleteUser(u.id)
    if (data.users.length < 200) break
  }
}
