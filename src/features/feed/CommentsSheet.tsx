import { X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { timeAgo, useAddComment, useComments } from './api'

export function CommentsSheet({ postId, onClose }: { postId: string; onClose: () => void }) {
  const { data = [], isPending } = useComments(postId)
  const add = useAddComment(postId)
  const [body, setBody] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!body.trim()) return
    await add.mutateAsync(body.trim())
    setBody('')
  }

  return (
    <div className="fixed inset-0 z-20 flex items-end bg-black/30" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Comments"
        className="mx-auto flex max-h-[75vh] w-full max-w-lg flex-col rounded-t-3xl bg-surface p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Comments</h2>
          <button type="button" onClick={onClose} aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <ul className="my-3 flex-1 space-y-3 overflow-y-auto">
          {isPending && <li className="text-stone-500">Gathering the margin notes…</li>}
          {!isPending && data.length === 0 && (
            <li className="text-stone-500">No margin notes yet. Scribble the first one.</li>
          )}
          {data.map((c) => (
            <li key={c.id} className="text-sm">
              <span className="font-semibold">{c.author?.display_name ?? c.author?.username}</span>{' '}
              <span className="text-xs text-stone-500">{timeAgo(c.created_at)}</span>
              <p className="text-stone-700">{c.body}</p>
            </li>
          ))}
        </ul>
        <form onSubmit={submit} className="flex gap-2 pb-[env(safe-area-inset-bottom)]">
          <Input
            aria-label="Write a comment"
            placeholder="Leave a note in the margin"
            value={body}
            maxLength={1000}
            onChange={(e) => setBody(e.target.value)}
          />
          <Button type="submit" disabled={add.isPending || !body.trim()}>
            Post
          </Button>
        </form>
      </div>
    </div>
  )
}
