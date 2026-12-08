import { Search } from 'lucide-react'
import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { useDebounced } from '@/features/books/BookSearch'
import { useSuggestedReaders } from '@/features/feed/discoverApi'
import { usePeopleSearch } from '@/features/friends/api'
import { byShelfShown, ReaderCard, useReaderCards } from '@/features/friends/ReaderCard'
import { NETWORKS, SocialIcon, type SocialKey } from '@/features/profile/socials'
import { cn } from '@/lib/utils'

export function People() {
  const [text, setText] = useState('')
  const q = useDebounced(text.trim(), 300)
  const { data: found = [], isFetching } = usePeopleSearch(q)
  const suggested = useSuggestedReaders()
  const searching = q.length >= 2
  const data = searching ? found : (suggested.data ?? [])
  const [on, setOn] = useState<SocialKey | null>(null)
  const cards = useReaderCards(data.map((p) => p.id))
  const ordered = searching ? data : byShelfShown(data, cards.data)
  const shown = on ? ordered.filter((p) => p[on]) : ordered
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold">Find friends</h1>
        <p className="mt-1 text-sm text-stone-500">
          Every good book club starts with one follow. Their reading and quotes land in your feed.
        </p>
      </div>
      <div className="relative">
        <Search className="absolute left-3 top-3 size-5 text-stone-400" aria-hidden />
        <Input
          type="search"
          aria-label="Search people"
          placeholder="Search by username or name"
          className="pl-10"
          value={text}
          autoFocus
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {!searching && data.length > 0 && <h2 className="-mb-2 text-lg font-semibold">Readers to follow</h2>}
      {data.length > 0 && (
        <>
          {/* Find readers you already follow elsewhere. */}
          <div className="-mb-1 flex gap-1.5 overflow-x-auto" role="group" aria-label="Filter readers">
            {[
              { key: null, name: 'All', icon: null },
              ...NETWORKS.map((n) => ({ key: n.key, name: `On ${n.name}`, icon: n.icon })),
            ].map((f) => (
              <button
                key={f.name}
                type="button"
                aria-pressed={on === f.key}
                onClick={() => setOn(f.key)}
                className={cn(
                  'flex shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-sm',
                  on === f.key
                    ? 'border-brand-600 bg-brand-50 font-medium text-brand-800'
                    : 'border-stone-200 text-stone-600',
                )}
              >
                {f.icon && <SocialIcon path={f.icon} className="size-3.5" />}
                {f.name}
              </button>
            ))}
          </div>
          <ul className="flex flex-col gap-3">
            {shown.map((p) => (
              <ReaderCard key={p.id} person={p} stats={cards.data?.get(p.id)} />
            ))}
          </ul>
          {shown.length === 0 && (
            <p className="text-center text-sm text-stone-500">
              No one in the reading room has linked that yet.
            </p>
          )}
        </>
      )}
      {q.length >= 2 && !isFetching && data.length === 0 && (
        <p className="text-center text-sm text-stone-500">Nobody found for “{q}”.</p>
      )}
    </section>
  )
}
