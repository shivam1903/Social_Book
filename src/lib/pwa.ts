import { registerSW } from 'virtual:pwa-register'

/**
 * Keep the installed app on the newest deploy.
 *
 * A home-screen app on iPhone resumes from memory instead of reloading, so the browser
 * never checks for a new service worker and people keep seeing an old build for days.
 * We check on launch, every time the app comes back to the foreground, and hourly.
 * With `registerType: 'autoUpdate'` the page reloads once the new version takes over.
 */
export function startPwaUpdates() {
  if (!('serviceWorker' in navigator)) return
  registerSW({
    immediate: true,
    onRegisteredSW(swUrl, registration) {
      if (!registration) return
      const check = async () => {
        if (registration.installing || !navigator.onLine) return
        // Skip the check if the network is down; the cached app keeps working.
        const res = await fetch(swUrl, { cache: 'no-store' }).catch(() => null)
        if (res?.status === 200) await registration.update().catch(() => undefined)
      }
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void check()
      })
      setInterval(() => void check(), 60 * 60 * 1000)
    },
  })
}
