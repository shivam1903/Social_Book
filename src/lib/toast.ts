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
    return "You're offline, like a book on a desert island. Reconnect and try again."
  // Supabase query errors are plain objects with a message, not Error instances.
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err && typeof (err as { message?: unknown }).message === 'string'
        ? (err as { message: string }).message
        : typeof err === 'string'
          ? err
          : ''
  if (/Failed to fetch|NetworkError/i.test(raw))
    return 'The page didn’t turn: check your connection and try again.'
  if (/statement timeout|canceling statement/i.test(raw))
    return 'That took longer than a Russian novel. Please try again.'
  return raw || 'Something got lost between the pages. Please try again.'
}
