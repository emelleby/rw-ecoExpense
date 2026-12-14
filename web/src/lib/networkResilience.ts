// Recover from short network outages (sleep/wake, flaky Wi-Fi) instead of
// leaving the user on an error page they have to reload by hand.

const TRANSIENT_PATTERNS = [
  /failed to fetch/i, // Chrome fetch
  /networkerror/i, // Firefox fetch
  /load failed/i, // Safari fetch
  /network error/i, // ClerkJS wraps fetch errors this way
  /dynamically imported module/i, // Vite lazy page chunk
  /importing a module script failed/i, // Safari lazy page chunk
  /error loading dynamically imported module/i,
]

export const isTransientNetworkError = (error: unknown): boolean => {
  if (!error) return false
  const message =
    typeof error === 'string'
      ? error
      : ((error as { message?: unknown }).message ?? String(error))
  return (
    typeof message === 'string' &&
    TRANSIENT_PATTERNS.some((pattern) => pattern.test(message))
  )
}

// ClerkJS v4 refreshes the session token on a 5 s poller and on tab focus.
// When that fetch fails it rethrows inside its own timer, so the rejection is
// uncaught and logged as an error, although the next poll retries by itself.
// Mark those rejections handled; every other rejection is left alone.
export const isClerkTokenRefreshNetworkError = (reason: unknown): boolean => {
  const message = (reason as { message?: unknown })?.message
  return (
    typeof message === 'string' &&
    message.includes('ClerkJS: Token refresh failed') &&
    isTransientNetworkError(message)
  )
}

let guardInstalled = false

export const installClerkRefreshGuard = (target: Window = window) => {
  if (guardInstalled || typeof target?.addEventListener !== 'function') return
  guardInstalled = true
  target.addEventListener('unhandledrejection', (event) => {
    if (isClerkTokenRefreshNetworkError(event.reason)) {
      event.preventDefault()
      console.warn('Clerk token refresh failed (offline?); it will retry.')
    }
  })
}

// Resolves once the app's own origin answers again, checking with backoff.
export const waitForConnection = (
  {
    initialDelay = 1000,
    maxDelay = 15000,
    probe = () =>
      fetch(window.location.origin + '/', {
        method: 'HEAD',
        cache: 'no-store',
      }).then((res) => res.ok),
  }: {
    initialDelay?: number
    maxDelay?: number
    probe?: () => Promise<boolean>
  } = {},
  signal?: { cancelled: boolean }
): Promise<void> =>
  new Promise((resolve) => {
    let delay = initialDelay
    const attempt = async () => {
      if (signal?.cancelled) return
      let ok = false
      try {
        ok = await probe()
      } catch {
        ok = false
      }
      if (signal?.cancelled) return
      if (ok) return resolve()
      delay = Math.min(delay * 2, maxDelay)
      setTimeout(attempt, delay)
    }
    setTimeout(attempt, initialDelay)
  })

// Stop auto-reloading if it keeps failing, so a real outage or a bug that
// only looks like a network error can't put the page in a reload loop.
const RELOAD_KEY = 'ecoexpense:networkReloads'
const RELOAD_WINDOW_MS = 2 * 60 * 1000
const MAX_AUTO_RELOADS = 3

export const canAutoReload = (
  storage: Pick<Storage, 'getItem' | 'setItem'> = window.sessionStorage,
  now = Date.now()
): boolean => {
  try {
    const recent: number[] = JSON.parse(storage.getItem(RELOAD_KEY) || '[]')
      .filter((t: unknown) => typeof t === 'number')
      .filter((t: number) => now - t < RELOAD_WINDOW_MS)
    if (recent.length >= MAX_AUTO_RELOADS) return false
    storage.setItem(RELOAD_KEY, JSON.stringify([...recent, now]))
    return true
  } catch {
    return false
  }
}
