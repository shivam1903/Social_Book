import { useSyncExternalStore } from 'react'

export type Toast = { id: number; message: string; tone: 'error' | 'info' }
let toasts: Toast[] = []
let nextId = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function toast(message: string, tone: Toast['tone'] = 'error') {
  const id = nextId++
  toasts = [...toasts.filter((t) => t.message !== message), { id, message, tone }]
  emit()
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id)
    emit()
  }, 4500)
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => toasts,
  )
}

export function friendlyError(err: unknown): string {
  if (typeof navigator !== 'undefined' && !navigator.onLine)
    return "You're offline. Try again when you're back online."
  const msg = err instanceof Error ? err.message : String(err)
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'Network problem. Please try again.'
  return msg || 'Something went wrong.'
}
