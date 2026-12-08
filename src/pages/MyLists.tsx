import { Plus, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { copy } from '@/copy'
import { useCreateList, useLists } from '@/features/lists/api'
import { ListCard } from '@/features/lists/ListCard'

export function MyLists() {
  const { data: lists = [], isPending } = useLists()
  const create = useCreateList()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h1 className="text-[1.9rem] leading-tight font-extrabold">{copy.lists.title}</h1>
        <p className="mt-1 text-sm text-stone-500">{copy.lists.hint}</p>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) create.mutate({ name }, { onSuccess: (id) => navigate(`/lists/${id}`) })
        }}
      >
        <Input
          aria-label="New list name"
          placeholder={copy.lists.namePlaceholder}
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          className="flex-1"
        />
        <Button type="submit" disabled={!name.trim() || create.isPending}>
          <Plus className="size-4" aria-hidden /> New list
        </Button>
      </form>
      {!isPending && lists.length === 0 ? (
        <EmptyState title="No lists yet" sticker="blank page">
          {copy.lists.empty}
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-3 mid:grid mid:grid-cols-2">
          {lists.map((l) => (
            <ListCard key={l.id} list={l} />
          ))}
        </ul>
      )}
      <Link
        to="/for-you?tab=lists"
        className="flex items-center gap-2 self-start text-sm font-semibold text-brand-700"
      >
        <Sparkles className="size-4" aria-hidden /> Or ask our librarian to make one for you
      </Link>
    </section>
  )
}
