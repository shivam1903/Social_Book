import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { copy } from '@/copy'
import { useSetShelf } from '@/features/books/api'

/** "Edit pages": your edition's page count, so % read and the last page match your copy. */
export function EditPages({
  bookId,
  override,
  catalogue,
}: {
  bookId: string
  override: number | null | undefined
  catalogue: number | null | undefined
}) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const setShelf = useSetShelf()

  function save(pages: number | null) {
    setShelf.mutate({ bookId, page_count_override: pages })
    setOpen(false)
    setValue('')
  }

  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="self-start text-xs font-semibold text-brand-700"
      >
        {copy.bookmark.editPages}
      </button>
    )
  const n = Math.round(Number(value))
  const ok = value.trim() !== '' && Number.isFinite(n) && n >= 1 && n <= 20000
  return (
    <div className="flex flex-col gap-1.5" data-testid="edit-pages">
      <p className="text-xs text-stone-600">{copy.bookmark.editPagesHelp(catalogue ?? null)}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          max={20000}
          aria-label="Pages in your copy"
          placeholder={String(override ?? catalogue ?? '')}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (ok) save(n)
            }
          }}
          className="w-28"
          autoFocus
        />
        <Button type="button" size="sm" disabled={!ok} onClick={() => save(n)}>
          {copy.bookmark.savePages}
        </Button>
        {override != null && (
          <Button type="button" size="sm" variant="ghost" onClick={() => save(null)}>
            {copy.bookmark.resetPages}
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  )
}
