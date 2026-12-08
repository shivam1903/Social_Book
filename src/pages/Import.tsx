import { ChevronRight, FileUp, ImageUp, Link2, Loader2, Type } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { BookCover } from '@/features/books/BookCover'
import { classifyLink, firstUrl, fitLabel } from '@/features/imports/detect'
import {
  fileToBase64,
  useAddImported,
  useRunImport,
  type ImportItem,
  type ImportResult,
} from '@/features/imports/api'
import imageCompression from 'browser-image-compression'
import { cn } from '@/lib/utils'

type Tab = 'link' | 'screenshot' | 'text'

export function Import() {
  const [params] = useSearchParams()
  const shared = [params.get('url'), params.get('text'), params.get('title')].filter(Boolean).join(' ')
  const sharedUrl = firstUrl(shared)
  const [tab, setTab] = useState<Tab>(sharedUrl || !shared ? 'link' : 'text')
  const [url, setUrl] = useState(sharedUrl ?? '')
  const [text, setText] = useState(sharedUrl ? '' : shared)
  const [file, setFile] = useState<File | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [done, setDone] = useState<number | null>(null)
  const run = useRunImport()
  const add = useAddImported()

  const linkKind = url ? classifyLink(url) : null

  useEffect(() => {
    if (!result) return
    // Preselect matched books that fit.
    setPicked(new Set(result.items.filter((i) => i.book_id && (i.fit_score ?? 0) >= 35).map((i) => i.id)))
  }, [result])

  async function go(deep = false) {
    setResult(null)
    setDone(null)
    if (tab === 'link') setResult(await run.mutateAsync({ youtubeUrl: url, deep }))
    if (tab === 'text') setResult(await run.mutateAsync({ text }))
    if (tab === 'screenshot' && file) {
      const small = await imageCompression(file, {
        maxSizeMB: 0.8,
        maxWidthOrHeight: 1600,
        fileType: 'image/jpeg',
      })
      setResult(await run.mutateAsync({ imageBase64: await fileToBase64(small), mimeType: 'image/jpeg' }))
    }
  }

  async function addSelected() {
    const items = result!.items.filter((i) => picked.has(i.id))
    await add.mutateAsync(items)
    setDone(items.length)
    setResult({ ...result!, items: result!.items.map((i) => (picked.has(i.id) ? { ...i, added: true } : i)) })
  }

  const canRun =
    (tab === 'link' && linkKind === 'youtube') ||
    (tab === 'text' && text.trim()) ||
    (tab === 'screenshot' && file)

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Import books</h1>
      <p className="-mt-2 text-sm text-stone-600">
        Spotted a reel or short raving about books? Rescue the titles and see which ones suit your shelf.
      </p>
      <Link
        to="/import/library"
        className="flex items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50 p-3 text-sm"
      >
        <FileUp className="size-5 shrink-0 text-brand-700" aria-hidden />
        <span className="flex-1">
          <span className="block font-semibold">Coming from Goodreads or StoryGraph?</span>
          <span className="text-stone-600">Move your whole library in, boxes and all, in one go.</span>
        </span>
        <ChevronRight className="size-4 text-stone-400" aria-hidden />
      </Link>
      <div role="tablist" className="grid grid-cols-3 rounded-full bg-stone-100 p-1 text-sm">
        {(
          [
            ['link', 'Link', Link2],
            ['screenshot', 'Screenshot', ImageUp],
            ['text', 'Text', Type],
          ] as const
        ).map(([t, label, Icon]) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn(
              'flex items-center justify-center gap-1 rounded-full py-1.5',
              tab === t && 'bg-surface font-semibold shadow-sm',
            )}
          >
            <Icon className="size-4" aria-hidden /> {label}
          </button>
        ))}
      </div>

      {tab === 'link' && (
        <div className="flex flex-col gap-2">
          <Input
            aria-label="Video link"
            placeholder="Paste a YouTube Shorts link"
            value={url}
            inputMode="url"
            onChange={(e) => setUrl(e.target.value)}
          />
          {(linkKind === 'instagram' || linkKind === 'tiktok') && (
            <div role="note" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              {linkKind === 'instagram' ? 'Instagram' : 'TikTok'} doesn't let apps read videos. Take a
              screenshot of the reel showing the books, or copy its caption, then use the{' '}
              <button type="button" className="font-semibold underline" onClick={() => setTab('screenshot')}>
                Screenshot
              </button>{' '}
              or{' '}
              <button type="button" className="font-semibold underline" onClick={() => setTab('text')}>
                Text
              </button>{' '}
              tab.
            </div>
          )}
          {linkKind === 'other' && (
            <p className="text-sm text-stone-600">Only YouTube links can be read directly.</p>
          )}
        </div>
      )}
      {tab === 'screenshot' && (
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 bg-surface p-6 text-center text-stone-600">
          <ImageUp className="size-8" aria-hidden />
          {file ? file.name : 'Choose a screenshot of the reel or post'}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label="Screenshot"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </label>
      )}
      {tab === 'text' && (
        <textarea
          aria-label="Caption or text"
          placeholder="Paste the caption or a list of books"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          className="rounded-xl border border-stone-300 bg-surface p-3 outline-none focus:border-brand-500"
        />
      )}

      <Button onClick={() => go()} disabled={!canRun || run.isPending}>
        {run.isPending ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden /> Combing the shelves…
          </>
        ) : (
          'Find books'
        )}
      </Button>
      {run.error && <p className="text-sm text-red-700">{run.error.message}</p>}

      {result && (
        <div className="flex flex-col gap-3">
          {result.note && (
            <div className="rounded-xl bg-stone-100 p-3 text-sm">
              {result.note}{' '}
              {tab === 'link' && (
                <button type="button" className="font-semibold text-brand-600" onClick={() => go(true)}>
                  Scan the video
                </button>
              )}
            </div>
          )}
          {result.items.length === 0 && !result.note && (
            <p className="text-stone-600">Not a single book in there. Plot twist.</p>
          )}
          <ul className="flex flex-col gap-2" aria-label="Books found">
            {result.items.map((i) => (
              <ImportRow
                key={i.id}
                item={i}
                checked={picked.has(i.id)}
                onToggle={() => {
                  const next = new Set(picked)
                  if (next.has(i.id)) next.delete(i.id)
                  else next.add(i.id)
                  setPicked(next)
                }}
              />
            ))}
          </ul>
          {result.items.some((i) => i.book_id && !i.added) && (
            <Button onClick={addSelected} disabled={!picked.size || add.isPending}>
              Add {picked.size} to Want to read
            </Button>
          )}
          {done !== null && (
            <p role="status" className="text-center text-sm text-green-800">
              Added {done} {done === 1 ? 'book' : 'books'} to Want to read.{' '}
              <Link to="/for-you" className="font-semibold">
                See For you
              </Link>
            </p>
          )}
          {tab === 'link' && !result.note && (
            <button type="button" className="text-sm text-stone-500 underline" onClick={() => go(true)}>
              Missing some? Scan the video
            </button>
          )}
        </div>
      )}
    </section>
  )
}

function ImportRow({
  item,
  checked,
  onToggle,
}: {
  item: ImportItem
  checked: boolean
  onToggle: () => void
}) {
  if (!item.book) {
    return (
      <li className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-surface p-3 text-sm">
        <div className="flex-1">
          <p className="font-medium">{item.title_guess}</p>
          {item.author_guess && <p className="text-stone-500">{item.author_guess}</p>}
          <p className="text-xs text-stone-500">Not on our shelves yet.</p>
        </div>
        <Link
          to={`/search?q=${encodeURIComponent(item.title_guess)}`}
          className="shrink-0 font-medium text-brand-600"
        >
          Search manually
        </Link>
      </li>
    )
  }
  const label = fitLabel(item.fit_score)
  return (
    <li
      className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-surface p-3"
      data-testid="import-item"
    >
      <BookCover book={item.book} className="w-12 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-book line-clamp-2 font-semibold leading-snug">{item.book.title}</p>
        <p className="truncate text-sm text-stone-500">{item.book.authors.slice(0, 2).join(', ')}</p>
        <p className="mt-1 text-xs">
          <span
            className={cn(
              'rounded-full px-2 py-0.5 font-medium',
              label === 'Fits you'
                ? 'bg-brand-50 text-brand-700'
                : label === 'Maybe'
                  ? 'bg-mark-100 text-mark-600'
                  : 'bg-stone-100 text-stone-700',
            )}
          >
            {label}
            {item.fit_score !== null ? `, ${item.fit_score}%` : ''}
          </span>
        </p>
      </div>
      {item.added ? (
        <span className="text-sm font-medium text-brand-600">Added</span>
      ) : (
        <input
          type="checkbox"
          aria-label={`Select ${item.book.title}`}
          checked={checked}
          onChange={onToggle}
          className="size-5 accent-brand-600"
        />
      )}
    </li>
  )
}
