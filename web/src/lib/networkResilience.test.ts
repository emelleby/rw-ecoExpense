import {
  canAutoReload,
  installClerkRefreshGuard,
  isClerkTokenRefreshNetworkError,
  isTransientNetworkError,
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
  })
})

describe('isClerkTokenRefreshNetworkError', () => {
  it('matches the Clerk refresh failure caused by the network', () => {
    expect(isClerkTokenRefreshNetworkError(clerkError)).toBe(true)
  })

  it('leaves other Clerk failures alone', () => {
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
  it('marks only Clerk network refresh rejections as handled', () => {
    const listeners: Array<(e: unknown) => void> = []
    const target = {
      addEventListener: (_: string, fn: (e: unknown) => void) =>
        listeners.push(fn),
    } as unknown as Window
    jest.spyOn(console, 'warn').mockImplementation(() => {})

    installClerkRefreshGuard(target)
    expect(listeners).toHaveLength(1)

    const clerkEvent = { reason: clerkError, preventDefault: jest.fn() }
    listeners[0](clerkEvent)
    expect(clerkEvent.preventDefault).toHaveBeenCalled()

    const otherEvent = { reason: new Error('boom'), preventDefault: jest.fn() }
    listeners[0](otherEvent)
    expect(otherEvent.preventDefault).not.toHaveBeenCalled()
  })
})

describe('waitForConnection', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it('retries with backoff until the probe succeeds', async () => {
    const probe = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
    const done = jest.fn()
    waitForConnection({ initialDelay: 100, maxDelay: 1000, probe }).then(done)

    await jest.advanceTimersByTimeAsync(100)
    expect(probe).toHaveBeenCalledTimes(1)
    await jest.advanceTimersByTimeAsync(200)
    expect(probe).toHaveBeenCalledTimes(2)
    await jest.advanceTimersByTimeAsync(400)
    expect(probe).toHaveBeenCalledTimes(3)
    expect(done).toHaveBeenCalled()
  })

  it('stops when cancelled', async () => {
    const probe = jest.fn().mockResolvedValue(false)
    const signal = { cancelled: false }
    waitForConnection({ initialDelay: 100, probe }, signal)
    await jest.advanceTimersByTimeAsync(100)
    signal.cancelled = true
    await jest.advanceTimersByTimeAsync(10000)
    expect(probe).toHaveBeenCalledTimes(1)
  })
})

describe('canAutoReload', () => {
  const memoryStorage = () => {
    const data: Record<string, string> = {}
    return {
      getItem: (k: string) => data[k] ?? null,
      setItem: (k: string, v: string) => {
        data[k] = v
      },
    }
  }

  it('allows three reloads within two minutes, then stops', () => {
    const storage = memoryStorage()
    expect(canAutoReload(storage, 0)).toBe(true)
    expect(canAutoReload(storage, 1000)).toBe(true)
    expect(canAutoReload(storage, 2000)).toBe(true)
    expect(canAutoReload(storage, 3000)).toBe(false)
    expect(canAutoReload(storage, 2 * 60 * 1000 + 1)).toBe(true)
  })
})
