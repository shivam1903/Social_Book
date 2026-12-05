import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { supabase } from '@/lib/supabase'

export type NewQuote = { bookId: string; image: File | null; text: string; page: number | null }

export function usePostQuote() {
  const { session } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ bookId, image, text, page }: NewQuote) => {
      const uid = session!.user.id
      let image_path: string | null = null
      if (image) {
        image_path = `${uid}/${crypto.randomUUID()}.jpg`
        const up = await supabase!.storage
          .from('quotes')
          .upload(image_path, image, { contentType: 'image/jpeg', upsert: false })
        if (up.error) throw up.error
      }
      const { data: quote, error } = await supabase!
        .from('quotes')
        .insert({ user_id: uid, book_id: bookId, image_path, text: text.trim() || null, page })
        .select('id')
        .single()
      if (error) throw error
      const post = await supabase!
        .from('posts')
        .insert({ user_id: uid, kind: 'quote', book_id: bookId, quote_id: quote.id })
      if (post.error) throw post.error
      return quote.id as string
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['feed'] }),
  })
}
