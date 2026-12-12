import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { copy } from '@/copy'
import { useSetBookmark } from './api'

/**
 * "Fix my bookmark": put the bookmark on any page without logging pages, a post or a streak day.
 * For bookmarks that ended up in the wrong place (older logs, a different edition).
 */
export function BookmarkFixer({ bookId, bookmark }: { bookId: string; bookmark: number | null }) {
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState('')
  const setBookmark = useSetBookmark()

  async function save() {
    const n = Math.round(Number(page))
    if (page.trim() === '' || !Number.isFinite(n) || n < 0) return
    await setBookmark.mutateAsync({ bookId, page: n })
    setOpen(false)
    setPage('')
  }

  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="self-start text-xs font-semibold text-brand-700"
      >
        {copy.bookmark.fix}
      </button>
    )
  return (
    // Not a <form>: it sits inside the Log screen's form.
    <div className="flex flex-col gap-1.5" data-testid="bookmark-fixer">
      <p className="text-xs text-stone-600">{copy.bookmark.fixHelp}</p>
      <div className="flex items-center gap-2">
        <Input
          type="number"
          inputMode="numeric"
          min={0}
          max={20000}
          aria-label="Bookmark page"
          placeholder={bookmark ? String(bookmark) : '0'}
          value={page}
          onChange={(e) => setPage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void save()
            }
          }}
          className="w-28"
          autoFocus
        />
        <Button
          type="button"
          size="sm"
          onClick={() => void save()}
          disabled={page.trim() === '' || setBookmark.isPending}
        >
          {copy.bookmark.save}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      {setBookmark.error && <p className="text-sm text-red-700">{setBookmark.error.message}</p>}
    </div>
  )
}
