import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

/**
 * Note something people looked for that we had no match for (only the text typed or read, no
 * user id). series-maintenance retries these weekly. Never fails the caller.
 */
export async function logMiss(
  db: SupabaseClient,
  kind: 'book' | 'series' | 'import',
  query: string,
  author?: string | null,
  reason?: string,
): Promise<void> {
  try {
    const { error } = await db.rpc('log_catalog_miss', {
      p_kind: kind,
      p_query: query.slice(0, 300),
      p_author: author ?? null,
      p_reason: reason ?? null,
    })
    if (error) console.warn('logging a catalogue miss failed', error.message)
  } catch (e) {
    console.warn('logging a catalogue miss failed', e)
  }
}
