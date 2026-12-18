import {
  hasAutoReloadBudget,
  installClerkRefreshGuard,
  isClerkTokenRefreshNetworkError,
  isTransientNetworkError,
  recordAutoReload,
  waitForConnection,
} from './networkResilience'

const clerkError = new Error(
  `ClerkJS: Token refresh failed (error='ClerkJS: Network error at "https://x.clerk.accounts.dev/v1/client/sessions/sess_1/tokens" - TypeError: NetworkError when attempting to fetch resource.. Please try again.')`
)

describe('isTransientNetworkError', () => {
  it.each([
    'Failed to fetch',
    'NetworkError when attempting to fetch resource.',
    'Load failed',
    'Failed to fetch dynamically imported module: https://app/assets/HomePage.js',
    'Importing a module script failed.',
  ])('treats "%s" as transient', (message) => {
    expect(isTransientNetworkError(new TypeError(message))).toBe(true)
  })

  it('does not treat ordinary bugs as transient', () => {
    expect(
      isTransientNetworkError(
        new TypeError("Cannot read properties of null (reading 'id')")
      )
    ).toBe(false)
    expect(isTransientNetworkError(undefined)).toBe(false)
    expect(isTransientNetworkError(null)).toBe(false)
  })
})

describe('isClerkTokenRefreshNetworkError', () => {
  it('matches the Clerk refresh failure caused by the network', () => {
    expect(isClerkTokenRefreshNetworkError(clerkError)).toBe(true)
  })

  it('leaves other Clerk failures and plain network errors alone', () => {
    expect(
      isClerkTokenRefreshNetworkError(
        new Error("ClerkJS: Token refresh failed (error='Unauthorized')")
      )
    ).toBe(false)
    expect(isClerkTokenRefreshNetworkError(new Error('Failed to fetch'))).toBe(
      false
    )
  })
})

describe('installClerkRefreshGuard', () => {
  const rejection = (reason: unknown) => {
    const event = new Event('unhandledrejection', { cancelable: true })
    Object.assign(event, { reason })
    window.dispatchEvent(event)
    return event
  }

  afterEach(() => vi.restoreAllMocks())

  it('marks only Clerk network refresh rejections as handled, once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    installClerkRefreshGuard()
    installClerkRefreshGuard()

    expect(rejection(clerkError).defaultPrevented).toBe(true)
    expect(warn).toHaveBeenCalledTimes(1)

    expect(rejection(new Error('boom')).defaultPrevented).toBe(false)
    expect(rejection(new Error('Failed to fetch')).defaultPrevented).toBe(false)
    expect(warn).toHaveBeenCalledTimes(1)
  })
})

describe('waitForConnection', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('probes the origin with HEAD, backing off until it answers', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true })
    global.fetch = fetchMock as unknown as typeof fetch
    const done = vi.fn()
    waitForConnection(new AbortController().signal).then(done)

    await vi.advanceTimersByTimeAsync(1000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      window.location.origin + '/',
      expect.objectContaining({ method: 'HEAD', cache: 'no-store' })
    )
    await vi.advanceTimersByTimeAsync(2000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(done).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(4000)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(done).toHaveBeenCalled()
  })

  it('stops when aborted', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false })
    global.fetch = fetchMock as unknown as typeof fetch
    const controller = new AbortController()
    waitForConnection(controller.signal)
    await vi.advanceTimersByTimeAsync(1000)
    controller.abort()
    await vi.advanceTimersByTimeAsync(60000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('auto reload budget', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
    vi.useFakeTimers({ now: 0 })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('reading the budget does not spend it', () => {
    for (let i = 0; i < 10; i++) expect(hasAutoReloadBudget()).toBe(true)
  })

  it('allows three recorded reloads within two minutes, then stops', () => {
    for (let i = 0; i < 3; i++) {
      expect(hasAutoReloadBudget()).toBe(true)
      expect(recordAutoReload()).toBe(true)
      vi.advanceTimersByTime(1000)
    }
    expect(hasAutoReloadBudget()).toBe(false)
    vi.advanceTimersByTime(2 * 60 * 1000)
    expect(hasAutoReloadBudget()).toBe(true)
  })

  it('refuses to reload when the attempt cannot be recorded', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    expect(recordAutoReload()).toBe(false)
  })
})
