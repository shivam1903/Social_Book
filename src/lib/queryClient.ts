import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { friendlyError, toast } from './toast'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
  },
  // Every failed save shows a toast; failed loads only when there's nothing cached to show
  // and the query isn't marked meta.quiet (optional extras like Open Library search).
  mutationCache: new MutationCache({
    onError: (err, _vars, _ctx, mutation) => {
      if (!mutation.meta?.quiet) toast(friendlyError(err))
    },
  }),
  queryCache: new QueryCache({
    onError: (err, query) => {
      if (query.state.data === undefined && !query.meta?.quiet) toast(friendlyError(err))
    },
  }),
})
