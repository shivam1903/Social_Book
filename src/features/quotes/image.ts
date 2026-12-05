import imageCompression from 'browser-image-compression'
import type { Area } from 'react-easy-crop'

export const MAX_UPLOAD_BYTES = 500 * 1024

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

/** Crops the image to the given pixel area and returns a JPEG blob. */
export async function cropImage(src: string, area: Area): Promise<Blob> {
  const img = await loadImage(src)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(area.width)
  canvas.height = Math.round(area.height)
  canvas
    .getContext('2d')!
    .drawImage(img, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('crop failed'))), 'image/jpeg', 0.92),
  )
}

/** Compresses to a JPEG under 500 KB (the plan's storage budget). */
export async function compressForUpload(blob: Blob): Promise<File> {
  const file = new File([blob], 'quote.jpg', { type: 'image/jpeg' })
  let out = await imageCompression(file, {
    maxSizeMB: 0.45,
    maxWidthOrHeight: 1600,
    useWebWorker: true,
    fileType: 'image/jpeg',
  })
  // Rare: very detailed photos can overshoot; shrink further.
  if (out.size > MAX_UPLOAD_BYTES) {
    out = await imageCompression(out, { maxSizeMB: 0.3, maxWidthOrHeight: 1200, fileType: 'image/jpeg' })
  }
  return out
}

/** English OCR in a web worker (tesseract.js). Loaded on demand. */
export async function ocrImage(blob: Blob): Promise<string> {
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker('eng')
  try {
    const { data } = await worker.recognize(blob)
    return data.text.replace(/\s+\n/g, '\n').trim()
  } finally {
    await worker.terminate()
  }
}
