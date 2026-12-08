import { Check, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { useMutualFriends, useSendRecs } from './recs'
import { copy } from '@/copy'

export function RecommendSheet({
  bookId,
  title,
  onClose,
}: {
  bookId: string
  title: string
  onClose: (sentTo?: number) => void
}) {
  const { data: friends = [], isPending } = useMutualFriends()
  const send = useSendRecs()
  const [picked, setPicked] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [share, setShare] = useState(true)

  async function submit() {
    await send.mutateAsync({ bookId, to: picked, note, share })
    onClose(picked.length)
  }

  return (
    <div className="fixed inset-0 z-20 flex items-end bg-black/30" onClick={() => onClose()}>
      <div
        role="dialog"
        aria-label="Recommend"
        className="mx-auto flex max-h-[80vh] w-full max-w-lg flex-col gap-3 rounded-t-3xl bg-surface p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-extrabold">Recommend “{title}”</h2>
          <button type="button" onClick={() => onClose()} aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        {isPending ? (
          <p className="text-stone-500">{copy.loading.bookClub}</p>
        ) : friends.length === 0 ? (
          <p className="text-sm text-stone-600">
            You can recommend to friends who follow you back.{' '}
            <Link to="/people" className="font-medium text-brand-600">
              Find friends
            </Link>
          </p>
        ) : (
          <ul className="flex-1 overflow-y-auto" aria-label="Friends">
            {friends.map((f) => {
              const on = picked.includes(f.id)
              const name = f.display_name ?? f.username
              return (
                <li key={f.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    aria-label={name}
                    onClick={() => setPicked(on ? picked.filter((p) => p !== f.id) : [...picked, f.id])}
                    className="flex w-full items-center gap-3 py-2 text-left"
                  >
                    <Avatar name={name} url={f.avatar_url} />
                    <span className="flex-1">
                      <span className="block font-medium">{name}</span>
                      <span className="text-sm text-stone-500">@{f.username}</span>
                    </span>
                    <span
                      className={cn(
                        'flex size-6 items-center justify-center rounded-full border',
                        on ? 'border-brand-600 bg-brand-600 text-on-primary' : 'border-stone-300',
                      )}
                    >
                      {on && <Check className="size-4" aria-hidden />}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        <Input
          aria-label="Note"
          placeholder="Why they'll love it (optional)"
          value={note}
          maxLength={300}
          onChange={(e) => setNote(e.target.value)}
        />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} />
          Also share to my feed
        </label>
        <Button onClick={submit} disabled={!picked.length || send.isPending}>
          {send.isPending
            ? copy.saving.recommend
            : `Send to ${picked.length || ''} ${picked.length === 1 ? 'friend' : 'friends'}`}
        </Button>
        {send.error && <p className="text-sm text-red-700">{send.error.message}</p>}
      </div>
    </div>
  )
}
