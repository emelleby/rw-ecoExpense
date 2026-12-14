// Recover from short network outages (sleep/wake, flaky Wi-Fi) instead of
// leaving the user on an error page they have to reload by hand.

const messageOf = (error: unknown): string => {
  if (typeof error === 'string') return error
  const message = (error as { message?: unknown } | null)?.message
  return typeof message === 'string' ? message : ''
}

// Any render-time error that says the network failed counts, not only a lazy
// page chunk: an Apollo "Failed to fetch" thrown during render is just as
// transient, and reloading once the connection is back is the right answer.
const TRANSIENT_PATTERNS = [
  /failed to fetch/i, // Chrome fetch, and Vite lazy page chunks
  /networkerror/i, // Firefox fetch
  /load failed/i, // Safari fetch
  /network error/i, // ClerkJS wraps fetch errors this way
  /dynamically imported module/i, // Vite lazy page chunk
  /importing a module script failed/i, // Safari lazy page chunk
]

export const isTransientNetworkError = (error: unknown): boolean => {
  const message = messageOf(error)
  return TRANSIENT_PATTERNS.some((pattern) => pattern.test(message))
}

// ClerkJS v4 refreshes the session token on a 5 s poller and on tab focus.
// When that fetch fails it rethrows inside its own timer, so the rejection is
// uncaught and logged as an error, although the next poll retries by itself.
export const isClerkTokenRefreshNetworkError = (reason: unknown): boolean =>
  messageOf(reason).includes('ClerkJS: Token refresh failed') &&
  isTransientNetworkError(reason)

let guardInstalled = false

// Mark those Clerk rejections handled; every other rejection is left alone.
export const installClerkRefreshGuard = () => {
  if (guardInstalled || typeof window === 'undefined') return
  guardInstalled = true
  window.addEventListener('unhandledrejection', (event) => {
    if (isClerkTokenRefreshNetworkError(event.reason)) {
      event.preventDefault()
      console.warn('Clerk token refresh failed (offline?); it will retry.')
    }
  })
}

const FIRST_PROBE_MS = 1000
const MAX_PROBE_INTERVAL_MS = 15000

// Resolves once the app's own origin answers again, checking after 1, 2, 4, 8
// and then every 15 s. Probing the origin is enough: a reload after a deploy
// fetches the new index.html and its new chunk names, and Clerk retries by
// itself once the app is up.
export const waitForConnection = (signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    let delay = FIRST_PROBE_MS
    const attempt = async () => {
      if (signal.aborted) return
      let ok = false
      try {
        const res = await fetch(window.location.origin + '/', {
          method: 'HEAD',
          cache: 'no-store',
          signal,
        })
        ok = res.ok
      } catch {
        ok = false
      }
      if (signal.aborted) return
      if (ok) return resolve()
      delay = Math.min(delay * 2, MAX_PROBE_INTERVAL_MS)
      setTimeout(attempt, delay)
    }
    setTimeout(attempt, FIRST_PROBE_MS)
  })

// Stop auto-reloading if it keeps failing, so a real outage or a bug that
// only looks like a network error can't put the page in a reload loop.
const RELOAD_KEY = 'ecoexpense:networkReloads'
const RELOAD_WINDOW_MS = 2 * 60 * 1000
const MAX_AUTO_RELOADS = 3

const recentAutoReloads = (): number[] => {
  const now = Date.now()
  const stored = JSON.parse(window.sessionStorage.getItem(RELOAD_KEY) || '[]')
  return (Array.isArray(stored) ? stored : []).filter(
    (t: unknown): t is number =>
      typeof t === 'number' && now - t < RELOAD_WINDOW_MS
  )
}

// Pure read: safe to call while rendering.
export const hasAutoReloadBudget = (): boolean => {
  try {
    return recentAutoReloads().length < MAX_AUTO_RELOADS
  } catch {
    return false
  }
}

// Returns false when the attempt can't be recorded: without a record the
// budget can't stop a loop, so the caller must not reload.
export const recordAutoReload = (): boolean => {
  try {
    window.sessionStorage.setItem(
      RELOAD_KEY,
      JSON.stringify([...recentAutoReloads(), Date.now()])
    )
    return true
  } catch {
    return false
  }
}

export const reloadPage = () => window.location.reload()
