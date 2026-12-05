import { createClient } from '@supabase/supabase-js'
import { expect, type Page } from '@playwright/test'

const url = process.env.SUPABASE_URL
const secret = process.env.SUPABASE_SECRET_KEY
export const admin = url && secret ? createClient(url, secret, { auth: { persistSession: false } }) : null

/** Creates a user via a magic link and opens it, as if they clicked the email. */
export async function signInNewUser(page: Page, baseURL: string) {
  const email = `test-e2e-${Date.now()}-${Math.floor(Math.random() * 1e4)}@example.com`
  const { data, error } = await admin!.auth.admin.generateLink({
    type: 'magiclink',
    email,
    options: { redirectTo: baseURL },
  })
  if (error) throw error
  await page.goto(data.properties.action_link)
  // Wait for supabase-js to store the session from the URL hash.
  await expect(page).toHaveURL(/\/onboarding$/)
  return data.user.id
}

/** Skips onboarding for tests that don't exercise it. */
export async function markOnboarded(
  userId: string,
  username = `e2e_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
) {
  const { error } = await admin!
    .from('profiles')
    .update({ onboarded: true, username, display_name: 'E2E', genres: ['Fantasy', 'Mystery', 'Poetry'] })
    .eq('id', userId)
  if (error) throw error
}
