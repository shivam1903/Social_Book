import { WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useToasts } from '@/lib/toast'
import { cn } from '@/lib/utils'

function useOnline() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return online
}

/** Offline banner and error toasts, shown above everything. */
export function StatusLayer() {
  const online = useOnline()
  const toasts = useToasts()
  return (
    <>
      {!online && (
        <p
          role="status"
          className="fixed inset-x-0 top-0 z-40 flex items-center justify-center gap-2 bg-stone-800 py-1.5 text-sm text-white"
        >
          <WifiOff className="size-4" aria-hidden /> You're offline. Showing what was saved on this device.
        </p>
      )}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-40 flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <p
            key={t.id}
            role="alert"
            className={cn(
              'pointer-events-auto max-w-md rounded-xl px-4 py-2 text-sm shadow-lg',
              t.tone === 'error' ? 'bg-red-700 text-white' : 'bg-stone-800 text-white',
            )}
          >
            {t.message}
          </p>
        ))}
      </div>
    </>
  )
}
