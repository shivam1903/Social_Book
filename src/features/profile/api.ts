import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Profile } from '@/types/app'

export type ProfilePatch = Partial<
  Pick<
    Profile,
    | 'username'
    | 'display_name'
    | 'avatar_url'
    | 'genres'
    | 'moods'
    | 'onboarded'
    | 'time_zone'
    | 'bio'
    | 'x_handle'
    | 'instagram_handle'
    | 'linkedin_handle'
    | 'follows_seen_at'
    | 'reading_formats'
    | 'reading_frequency'
    | 'yearly_goal'
    | 'goal_year'
    | 'theme'
    | 'onboarding_step'
    | 'onboarding_skipped_from'
  >
>

export async function isUsernameAvailable(username: string): Promise<boolean> {
  const { data, error } = await supabase!.rpc('username_available', { p_username: username })
  if (error) throw error
  return Boolean(data)
}

export function useUpdateProfile(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (patch: ProfilePatch) => {
      const { data, error } = await supabase!
        .from('profiles')
        .update(patch)
        .eq('id', userId!)
        .select('*')
        .single()
      if (error) throw error
      return data as Profile
    },
    onSuccess: (profile) => queryClient.setQueryData(['profile', userId], profile),
  })
}
