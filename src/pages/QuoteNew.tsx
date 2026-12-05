import { Camera, Loader2, ScanText } from 'lucide-react'
import { useEffect, useState } from 'react'
import Cropper, { type Area } from 'react-easy-crop'
import { useNavigate, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useBook } from '@/features/books/api'
import { usePostQuote } from '@/features/quotes/api'
import { compressForUpload, cropImage, ocrImage } from '@/features/quotes/image'

export function QuoteNew() {
  const [params] = useSearchParams()
  const bookId = params.get('book') ?? undefined
  const { data: book } = useBook(bookId)
  const navigate = useNavigate()
  const post = usePostQuote()

  const [src, setSrc] = useState<string | null>(null)
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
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

  if (!bookId) return <p>Pick a book from the Log tab first.</p>

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Add a quote</h1>
      {book && <p className="-mt-2 text-stone-600">{book.title}</p>}

      {!src && !preview && (
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 bg-white p-8 text-stone-600">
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
              aspect={4 / 3}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={(_a, px) => setArea(px)}
            />
          </div>
          <Button onClick={useCrop} disabled={busy}>
            {busy ? 'Preparing…' : 'Use this crop'}
          </Button>
        </div>
      )}

      {preview && (
        <div className="flex flex-col gap-2">
          <img src={preview} alt="Cropped quote" className="rounded-2xl" />
          <p className="text-xs text-stone-500">{Math.round((image?.size ?? 0) / 1024)} KB</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={runOcr} disabled={ocrBusy}>
              {ocrBusy ? <Loader2 className="size-4 animate-spin" /> : <ScanText className="size-4" />}
              {ocrBusy ? 'Reading text…' : 'Read text from photo'}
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
          className="rounded-xl border border-stone-300 bg-white p-3 font-normal outline-none focus:border-brand-500"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Page (optional)
        <Input type="number" inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value)} />
      </label>
      <Button size="lg" onClick={submit} disabled={post.isPending || (!image && !text.trim())}>
        {post.isPending ? 'Posting…' : 'Share quote'}
      </Button>
      {post.error && <p className="text-sm text-red-700">{post.error.message}</p>}
    </section>
  )
}
