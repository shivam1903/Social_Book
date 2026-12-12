import { Camera, Images, Loader2, ScanText } from 'lucide-react'
import { useEffect, useState } from 'react'
import Cropper, { type Area } from 'react-easy-crop'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { useBook, useShelfEntry } from '@/features/books/api'
import { usePostQuote } from '@/features/quotes/api'
import { useLogReading } from '@/features/logs/api'
import { dayLabel } from '@/features/logs/heatmapData'
import { FinishPrompt } from '@/features/logs/FinishPrompt'
import { compressForUpload, cropImage, ocrImage } from '@/features/quotes/image'
import { copy } from '@/copy'

const SHAPES = {
  photo: { label: 'Whole photo', aspect: 0 },
  wide: { label: 'Wide', aspect: 3 },
  landscape: { label: '4:3', aspect: 4 / 3 },
  square: { label: 'Square', aspect: 1 },
  tall: { label: 'Tall', aspect: 3 / 4 },
} as const
type Shape = keyof typeof SHAPES

/** Reading typed on the Log screen but not saved yet, passed along as router state. */
export type PendingLog = {
  /** The page read up to; pages read are worked out from the bookmark. */
  endPage: number | null
  /** First log of a book only: where the reader was before. */
  startPage?: number | null
  minutes: number | null
  note: string
  logDate: string | null // null = today
}
export type QuoteNewState = { pendingLog?: PendingLog }

export function QuoteNew() {
  const [params] = useSearchParams()
  const bookId = params.get('book') ?? undefined
  const { data: book } = useBook(bookId)
  const navigate = useNavigate()
  const post = usePostQuote()
  const logReading = useLogReading()
  const pendingLog = (useLocation().state as QuoteNewState | null)?.pendingLog
  const [saveLog, setSaveLog] = useState(true)
  const [logSaved, setLogSaved] = useState(false)
  // The saved log reached the last page: ask "Finished it?" before leaving.
  const [reachedEnd, setReachedEnd] = useState(false)
  const [askFinish, setAskFinish] = useState(false)

  const [src, setSrc] = useState<string | null>(null)
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  // The photo's own shape is the default, so a wide strip of text or a tall page fits whole.
  const [natural, setNatural] = useState(4 / 3)
  const [shape, setShape] = useState<Shape>('photo')
  const aspect = shape === 'photo' ? natural : SHAPES[shape].aspect
  const [area, setArea] = useState<Area | null>(null)
  const [image, setImage] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [text, setText] = useState('')
  // The page starts as the one you just reached, else where your bookmark is.
  const { data: entry } = useShelfEntry(bookId)
  const [pageTyped, setPage] = useState<string | null>(null)
  const startPage = pendingLog?.endPage ?? (entry?.current_page || null)
  const page = pageTyped ?? (startPage ? String(startPage) : '')
  const [ocrBusy, setOcrBusy] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => () => void (src && URL.revokeObjectURL(src)), [src])
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (!f) return
    setImage(null)
    setPreview(null)
    setShape('photo')
    setCrop({ x: 0, y: 0 })
    setZoom(1)
    setSrc(URL.createObjectURL(f))
  }

  async function useCrop() {
    if (!src || !area) return
    setBusy(true)
    try {
      const file = await compressForUpload(await cropImage(src, area))
      setImage(file)
      setPreview(URL.createObjectURL(file))
      setSrc(null)
    } finally {
      setBusy(false)
    }
  }

  async function runOcr() {
    if (!image) return
    setOcrBusy(true)
    try {
      setText(await ocrImage(image))
    } finally {
      setOcrBusy(false)
    }
  }

  async function submit() {
    if (!bookId) return
    // Save the unsaved pages first, once, so a failed quote upload can be retried without logging twice.
    let end = reachedEnd
    if (pendingLog && saveLog && !logSaved) {
      const res = await logReading.mutateAsync({ bookId, ...pendingLog })
      setLogSaved(true)
      end = !res.bookmark_moved && Boolean(res.page_count) && res.end_page >= res.page_count!
      setReachedEnd(end)
    }
    await post.mutateAsync({ bookId, image, text, page: page ? Number(page) : null })
    if (end && book) setAskFinish(true)
    else navigate('/')
  }

  if (!bookId) return <p>{copy.hints.quoteNoBook}</p>
  if (askFinish && book)
    return (
      <section className="flex flex-col gap-4">
        <p role="status" className="rounded-xl bg-green-50 p-3 text-green-900">
          Quote shared. {copy.log.lastPage}
        </p>
        <FinishPrompt book={book} onDone={() => navigate('/')} />
      </section>
    )

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-[1.9rem] leading-tight font-extrabold">Add a quote</h1>
      {book && <p className="-mt-2 text-stone-600">{book.title}</p>}

      {!src && !preview && (
        <div className="flex flex-col gap-2">
          {/* No `capture` here: iOS then offers Photo Library, Take Photo and Choose File. */}
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 bg-surface p-8 text-stone-600">
            <Images className="size-8" aria-hidden />
            Choose a photo of the page
            <span className="text-xs text-stone-500">From your library, files or camera</span>
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              aria-label="Quote photo"
              onChange={onFile}
            />
          </label>
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-full border border-stone-300 bg-surface px-4 py-2 text-sm font-medium text-stone-700">
            <Camera className="size-4" aria-hidden />
            Take a photo now
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              aria-label="Use camera"
              onChange={onFile}
            />
          </label>
        </div>
      )}

      {src && (
        <div className="flex flex-col gap-3">
          <div className="relative h-80 overflow-hidden rounded-2xl bg-black">
            <Cropper
              image={src}
              crop={crop}
              zoom={zoom}
              aspect={aspect}
              onMediaLoaded={(m) => m.naturalHeight && setNatural(m.naturalWidth / m.naturalHeight)}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={(_a, px) => setArea(px)}
            />
          </div>
          <div role="group" aria-label="Crop shape" className="flex flex-wrap gap-2">
            {(Object.keys(SHAPES) as Shape[]).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={shape === k}
                onClick={() => {
                  setShape(k)
                  setZoom(1)
                  setCrop({ x: 0, y: 0 })
                }}
                className={cn(
                  'rounded-full border px-3 py-1.5 text-sm font-medium',
                  shape === k
                    ? 'border-brand-600 bg-brand-600 text-on-primary'
                    : 'border-stone-300 bg-surface text-stone-700 hover:border-brand-500',
                )}
              >
                {SHAPES[k].label}
              </button>
            ))}
          </div>
          <Button onClick={useCrop} disabled={busy}>
            {busy ? copy.saving.crop : 'Use this crop'}
          </Button>
        </div>
      )}

      {preview && (
        <div className="flex flex-col gap-2">
          <img
            src={preview}
            alt="Cropped quote"
            className="max-h-[28rem] w-full rounded-2xl object-contain"
          />
          <p className="text-xs text-stone-500">{Math.round((image?.size ?? 0) / 1024)} KB</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={runOcr} disabled={ocrBusy}>
              {ocrBusy ? <Loader2 className="size-4 animate-spin" /> : <ScanText className="size-4" />}
              {ocrBusy ? copy.saving.ocr : 'Read text from photo'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setPreview(null)
                setImage(null)
              }}
            >
              Retake
            </Button>
          </div>
        </div>
      )}

      <label className="flex flex-col gap-1 text-sm font-medium">
        Quote text (optional)
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          maxLength={2000}
          className="rounded-xl border border-stone-300 bg-surface p-3 font-normal outline-none focus:border-brand-500"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Page (optional)
        <Input type="number" inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value)} />
      </label>
      {pendingLog && !logSaved && (
        <label className="flex items-center gap-3 rounded-2xl bg-brand-50 p-3 text-sm">
          <input
            type="checkbox"
            checked={saveLog}
            onChange={(e) => setSaveLog(e.target.checked)}
            className="size-5 accent-brand-600"
          />
          <span>
            Also log{' '}
            <span className="font-semibold">
              {pendingLog.endPage != null ? `up to page ${pendingLog.endPage}` : `${pendingLog.minutes} min`}
            </span>{' '}
            for {pendingLog.logDate ? dayLabel(pendingLog.logDate) : 'today'}
          </span>
        </label>
      )}
      <Button
        size="lg"
        onClick={submit}
        disabled={post.isPending || logReading.isPending || (!image && !text.trim())}
      >
        {post.isPending || logReading.isPending ? copy.saving.quote : 'Share quote'}
      </Button>
      {logReading.error && <p className="text-sm text-red-700">{logReading.error.message}</p>}
      {post.error && <p className="text-sm text-red-700">{post.error.message}</p>}
    </section>
  )
}
