// A tab left open across deploys still runs the old build. Its lazy page
// chunks are gone from the server, so the next page change fails and lands on
// the fatal error page. Notice a new deploy when the tab comes back (or every
// 15 minutes) and turn the next page change into a full load of the new build.
// History blockers (unsaved-form guards) run before the listener, so a reload
// never skips them.

import { gHistory } from '@cedarjs/router/dist/history'

const ENTRY_SCRIPT = /<script[^>]+src="(\/assets\/index-[^"]+\.js)"/

const MIN_CHECK_INTERVAL_MS = 60 * 1000
const PERIODIC_CHECK_MS = 15 * 60 * 1000

// The build's entry script, e.g. /assets/index-UPuGnWPt.js. Null in dev,
// where Vite serves unhashed sources.
export const entryScriptOf = (html: string): string | null =>
  html.match(ENTRY_SCRIPT)?.[1] ?? null

const loadedEntryScript = (): string | null => {
  const script = document.querySelector<HTMLScriptElement>(
    'script[type="module"][src*="/assets/index-"]'
  )
  return script ? new URL(script.src).pathname : null
}

export const fetchLatestEntryScript = async (): Promise<string | null> => {
  try {
    const res = await fetch(window.location.origin + '/', { cache: 'no-store' })
    return res.ok ? entryScriptOf(await res.text()) : null
  } catch {
    return null // offline: try again on the next check
  }
}

let installed = false

export const installDeployWatcher = () => {
  if (installed || typeof window === 'undefined') return
  const loaded = loadedEntryScript()
  if (!loaded) return
  installed = true

  let newDeploy = false
  let lastCheck = 0

  const check = async () => {
    const now = Date.now()
    if (newDeploy || now - lastCheck < MIN_CHECK_INTERVAL_MS) return
    lastCheck = now
    const latest = await fetchLatestEntryScript()
    if (latest && latest !== loaded) newDeploy = true
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check()
  })
  window.addEventListener('online', () => {
    lastCheck = 0
    check()
  })
  setInterval(() => {
    if (document.visibilityState === 'visible') check()
  }, PERIODIC_CHECK_MS)

  // Runs after the router has changed the URL, so the reload opens the page
  // the user asked for.
  gHistory.listen(() => {
    if (newDeploy) window.location.reload()
  })
}
