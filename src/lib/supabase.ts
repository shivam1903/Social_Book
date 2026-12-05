import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** True when the browser app has the two public Supabase env vars. */
export const isSupabaseConfigured = Boolean(url && anonKey)

/**
 * The one Supabase client for the app. It is null until .env.local has
 * VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, so the shell still renders.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url!, anonKey!, { auth: { persistSession: true, autoRefreshToken: true } })
  : null
