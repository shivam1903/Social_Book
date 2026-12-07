import { supabase } from '@/lib/supabase'

/** Call an Edge Function and surface its own error message, not "non-2xx status code". */
export async function invoke<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase!.functions.invoke(name, { body })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const msg = ctx ? ((await ctx.json().catch(() => null))?.error as string | undefined) : undefined
    throw new Error(msg ?? 'Something got lost between the pages. Try again in a minute.')
  }
  return data as T
}
