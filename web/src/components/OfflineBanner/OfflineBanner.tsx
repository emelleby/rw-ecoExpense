import { useEffect, useState } from 'react'

// A quiet notice instead of an error page while the browser is offline, e.g.
// right after the laptop wakes up and before Wi-Fi is back.
const OfflineBanner = () => {
  const [offline, setOffline] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  )

  useEffect(() => {
    const goOffline = () => setOffline(true)
    const goOnline = () => setOffline(false)
    window.addEventListener('offline', goOffline)
    window.addEventListener('online', goOnline)
    return () => {
      window.removeEventListener('offline', goOffline)
      window.removeEventListener('online', goOnline)
    }
  }, [])

  if (!offline) return null

  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-50 bg-amber-500 px-4 py-1 text-center text-sm font-medium text-amber-950"
    >
      You are offline. We&apos;ll reconnect automatically when the connection is
      back.
    </div>
  )
}

export default OfflineBanner
