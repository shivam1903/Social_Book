import { ArrowLeft, FileUp, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { SHELF_LABELS } from '@/features/books/ShelfButtons'
import { countLibrary, parseLibrary, type LibraryRow, type LibrarySource } from '@/features/imports/library'
import { useLibraryImport } from '@/features/imports/libraryImport'
import type { ShelfStatus } from '@/types/app'

const NAME: Record<LibrarySource, string> = { goodreads: 'Goodreads', storygraph: 'StoryGraph' }
const ORDER: ShelfStatus[] = ['read', 'reading', 'want', 'paused', 'dnf']

/** Bring a whole Goodreads or StoryGraph library in from its CSV export. */
export function ImportLibrary() {
  const [file, setFile] = useState<{ name: string; source: LibrarySource; rows: LibraryRow[] } | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const { run, progress, error } = useLibraryImport()
  const running = Boolean(progress && !progress.finished && !error)

  async function pick(f: File | undefined) {
    setFileError(null)
    setFile(null)
    if (!f) return
    try {
      const parsed = parseLibrary(await f.text())
      if (!parsed.rows.length) throw new Error('That export has no books in it.')
      setFile({ name: f.name, ...parsed })
    } catch (e) {
      setFileError((e as Error).message)
    }
  }

  const counts = file ? countLibrary(file.rows) : null
  const rated = file?.rows.filter((r) => r.rating).length ?? 0

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Link
          to="/shelves"
          aria-label="Back to shelves"
          className="-ml-2 rounded-full p-2 hover:bg-stone-100"
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <h1 className="text-xl font-bold">Bring your books over</h1>
      </div>
      <p className="-mt-2 text-sm text-stone-600">
        Move your whole Goodreads or StoryGraph library here: shelves, star ratings, dates read and reviews.
        The more you bring, the better your For you picks get from day one.
      </p>

      {!progress && (
        <>
          <details className="rounded-2xl border border-stone-200 bg-white p-4 text-sm" open>
            <summary className="cursor-pointer font-semibold">Get your Goodreads file</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-stone-700">
              <li>
                On a computer or phone browser, open{' '}
                <a
                  href="https://www.goodreads.com/review/import"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-brand-700 underline"
                >
                  goodreads.com/review/import
                </a>{' '}
                (the Goodreads app can’t export).
              </li>
              <li>Tap “Export Library”, wait a minute, then download the .csv file.</li>
            </ol>
          </details>
          <details className="rounded-2xl border border-stone-200 bg-white p-4 text-sm">
            <summary className="cursor-pointer font-semibold">Get your StoryGraph file</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-stone-700">
              <li>In StoryGraph, open your profile picture, then Manage Account.</li>
              <li>Tap “Export StoryGraph Library”, then “Generate export”, and download the .csv file.</li>
            </ol>
          </details>

          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 bg-white p-6 text-center text-stone-600">
            <FileUp className="size-8" aria-hidden />
            {file ? file.name : 'Choose your export (.csv)'}
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              aria-label="Library export"
              onChange={(e) => pick(e.target.files?.[0])}
            />
          </label>
          {fileError && (
            <p role="alert" className="text-sm text-red-700">
              {fileError}
            </p>
          )}
          {file && counts && (
            <div className="flex flex-col gap-3 rounded-2xl bg-brand-50 p-4" data-testid="library-summary">
              <p className="font-semibold">
                {NAME[file.source]} export: {file.rows.length} {file.rows.length === 1 ? 'book' : 'books'}
              </p>
              <ul className="flex flex-wrap gap-1.5 text-sm">
                {ORDER.filter((s) => counts[s]).map((s) => (
                  <li key={s} className="rounded-full bg-white px-3 py-1">
                    {SHELF_LABELS[s]} <span className="font-semibold">{counts[s]}</span>
                  </li>
                ))}
              </ul>
              {rated > 0 && <p className="text-sm text-stone-600">{rated} star ratings come along too.</p>}
              <p className="text-xs text-stone-500">
                Books already on your shelves stay as they are. Reviews stay private to you.
              </p>
              <Button onClick={() => run(file.rows)}>Import {file.rows.length} books</Button>
            </div>
          )}
        </>
      )}

      {progress && (
        <div
          className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4"
          data-testid="library-progress"
        >
          {running ? (
            <>
              <p className="flex items-center gap-2 font-semibold">
                <Loader2 className="size-4 animate-spin text-brand-600" aria-hidden />
                Shelving your books… {progress.done} of {progress.total}
              </p>
              <div
                className="h-2 overflow-hidden rounded-full bg-stone-100"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.done}
              >
                <div
                  className="h-full rounded-full bg-brand-600 transition-[width]"
                  style={{ width: `${(progress.done / progress.total) * 100}%` }}
                />
              </div>
              <p className="text-xs text-stone-500">
                Keep this page open. Big libraries take a few minutes while we find each book.
              </p>
            </>
          ) : (
            <p className="font-semibold">{error ? 'The import stopped partway.' : 'All done.'}</p>
          )}
          <p className="text-sm text-stone-700" data-testid="library-result">
            Added {progress.added} to your shelves
            {progress.updated > 0 && `, moved ${progress.updated} off Want to read`}
            {progress.already > 0 && `, ${progress.already} were already there`}.
          </p>
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error} Importing the same file again picks up where it stopped.
            </p>
          )}
          {!running && progress.missing.length > 0 && (
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium">
                We couldn’t find{' '}
                {progress.missing.length === 1 ? 'this book' : `these ${progress.missing.length} books`}.
                Search for {progress.missing.length === 1 ? 'it' : 'them'} yourself:
              </p>
              <ul className="flex flex-col divide-y divide-stone-100 text-sm" data-testid="library-missing">
                {progress.missing.map((r, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="min-w-0 truncate">
                      {r.title}
                      {r.author && <span className="text-stone-500"> · {r.author}</span>}
                    </span>
                    <Link
                      to={`/search?q=${encodeURIComponent(r.title.replace(/\s*\([^)]*\)\s*$/, ''))}`}
                      className="shrink-0 font-medium text-brand-700"
                    >
                      Search
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!running && (
            <div className="flex gap-2">
              <Link to="/shelves?tab=read" className="font-medium text-brand-700">
                See your shelves
              </Link>
              <span className="text-stone-300">·</span>
              <Link to="/for-you" className="font-medium text-brand-700">
                See your picks
              </Link>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
