// This page will be rendered when an error makes it all the way to the top of the
// application without being handled by a Javascript catch statement or React error
// boundary.
//
// You can modify this page as you wish, but it is important to keep things simple to
// avoid the possibility that it will cause its own error. If it does, Redwood will
// still render a generic error page, but your users will prefer something a bit more
// thoughtful :)

import { useEffect, useState } from 'react'

// This import will be automatically removed when building for production
import { DevFatalErrorPage } from '@redwoodjs/web/dist/components/DevFatalErrorPage'

import {
  hasAutoReloadBudget,
  isTransientNetworkError,
  recordAutoReload,
  reloadPage,
  waitForConnection,
} from 'src/lib/networkResilience'

// Plain CSS rather than Tailwind/shadcn: this page renders when the app tree
// may be broken, so it depends on as little of it as possible.
const styles = `
  html, body {
    margin: 0;
  }
  html * {
    box-sizing: border-box;
  }
  main {
    display: flex;
    align-items: center;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif;
    text-align: center;
    background-color: #E2E8F0;
    height: 100vh;
  }
  section {
    background-color: white;
    border-radius: 0.25rem;
    width: 32rem;
    padding: 1rem;
    margin: 0 auto;
    box-shadow: 0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06);
  }
  h1 {
    font-size: 2rem;
    margin: 0;
    font-weight: 500;
    line-height: 1;
    color: #2D3748;
  }
  p {
    color: #4A5568;
  }
  button {
    margin-top: 0.5rem;
    padding: 0.5rem 1rem;
    border: 0;
    border-radius: 0.25rem;
    background-color: #2D3748;
    color: white;
    font: inherit;
    cursor: pointer;
  }
`

// A page chunk or request that failed because the network dropped (laptop
// waking up, flaky Wi-Fi) lands here. Wait for the connection to come back
// and reload, instead of asking the user to do it. The reload button stays on
// the reconnecting screen for anyone who knows they are back online sooner.
export const ProdFatalErrorPage = ({ error }: { error?: unknown }) => {
  const [autoRetry] = useState(
    () => isTransientNetworkError(error) && hasAutoReloadBudget()
  )

  useEffect(() => {
    if (!autoRetry) return
    const controller = new AbortController()
    waitForConnection(controller.signal).then(() => {
      if (!controller.signal.aborted && recordAutoReload()) reloadPage()
    })
    return () => controller.abort()
  }, [autoRetry])

  return (
    <main>
      <style dangerouslySetInnerHTML={{ __html: styles }} />
      <section>
        {autoRetry ? (
          <>
            <h1>
              <span>Reconnecting…</span>
            </h1>
            <p role="status">
              We lost the connection. The page will reload by itself as soon as
              it is back.
            </p>
          </>
        ) : (
          <h1>
            <span>Something went wrong</span>
          </h1>
        )}
        <button type="button" onClick={reloadPage}>
          Reload page
        </button>
      </section>
    </main>
  )
}

export default DevFatalErrorPage || ProdFatalErrorPage
