import { Camera, Loader2, ScanText } from 'lucide-react'
import { useEffect, useState } from 'react'
import Cropper, { type Area } from 'react-easy-crop'
import { useNavigate, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { useBook } from '@/features/books/api'
import { usePostQuote } from '@/features/quotes/api'
import { compressForUpload, cropImage, ocrImage } from '@/features/quotes/image'

const SHAPES = {
  photo: { label: 'Whole photo', aspect: 0 },
  wide: { label: 'Wide', aspect: 3 },
  landscape: { label: '4:3', aspect: 4 / 3 },
  square: { label: 'Square', aspect: 1 },
  tall: { label: 'Tall', aspect: 3 / 4 },
} as const
type Shape = keyof typeof SHAPES

export function QuoteNew() {
  const [params] = useSearchParams()
  const bookId = params.get('book') ?? undefined
  const { data: book } = useBook(bookId)
  const navigate = useNavigate()
  const post = usePostQuote()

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
  const [page, setPage] = useState('')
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
    await post.mutateAsync({ bookId, image, text, page: page ? Number(page) : null })
    navigate('/')
  }

  if (!bookId) return <p>Pick a book from the Log tab first, so we know whose words these are.</p>

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Add a quote</h1>
      {book && <p className="-mt-2 text-stone-600">{book.title}</p>}

      {!src && !preview && (
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 bg-surface p-8 text-stone-600">
          <Camera className="size-8" aria-hidden />
          Take or choose a photo of the page
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            aria-label="Quote photo"
            onChange={onFile}
          />
        </label>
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
            {busy ? 'Trimming the margins…' : 'Use this crop'}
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
              {ocrBusy ? 'Squinting at the page…' : 'Read text from photo'}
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
      <Button size="lg" onClick={submit} disabled={post.isPending || (!image && !text.trim())}>
        {post.isPending ? 'Pinning it to the board…' : 'Share quote'}
      </Button>
      {post.error && <p className="text-sm text-red-700">{post.error.message}</p>}
    </section>
  )
}
