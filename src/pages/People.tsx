import { Search } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { Input } from '@/components/ui/input'
import { useDebounced } from '@/features/books/BookSearch'
import { usePeopleSearch } from '@/features/friends/api'
import { FollowButton } from '@/features/friends/FollowButton'

export function People() {
  const [text, setText] = useState('')
  const q = useDebounced(text.trim(), 300)
  const { data = [], isFetching } = usePeopleSearch(q)
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Find friends</h1>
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
      <ul className="divide-y divide-stone-200">
        {data.map((p) => (
          <li key={p.id} className="flex items-center gap-3 py-2">
            <Link to={`/u/${p.username}`} className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar name={p.display_name ?? p.username} url={p.avatar_url} />
              <span className="min-w-0">
                <span className="block truncate font-medium">{p.display_name ?? p.username}</span>
                <span className="block truncate text-sm text-stone-500">@{p.username}</span>
              </span>
            </Link>
            <FollowButton userId={p.id} />
          </li>
        ))}
      </ul>
      {q.length >= 2 && !isFetching && data.length === 0 && (
        <p className="text-center text-sm text-stone-500">Nobody found for “{q}”.</p>
      )}
    </section>
  )
}
