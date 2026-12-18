import type { MockInstance } from 'vitest'

import { act, fireEvent, render, screen } from '@cedarjs/testing/web'

import * as networkResilience from 'src/lib/networkResilience'

import { ProdFatalErrorPage } from './FatalErrorPage'

const chunkError = new TypeError(
  'Failed to fetch dynamically imported module: /assets/HomePage.js'
)

describe('ProdFatalErrorPage', () => {
  let reloadPage: MockInstance

  beforeEach(() => {
    window.sessionStorage.clear()
    vi.useFakeTimers()
    reloadPage = vi
      .spyOn(networkResilience, 'reloadPage')
      .mockImplementation(() => {})
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('reloads by itself once the connection is back after a network error', async () => {
    global.fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue({ ok: true }) as unknown as typeof fetch

    render(<ProdFatalErrorPage error={chunkError} />)

    expect(screen.getByText('Reconnecting…')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(reloadPage).not.toHaveBeenCalled()
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(reloadPage).toHaveBeenCalledTimes(1)
  })

  it('does not spend the reload budget by rendering', () => {
    for (let i = 0; i < 5; i++) {
      const { unmount } = render(<ProdFatalErrorPage error={chunkError} />)
      unmount()
    }
    expect(networkResilience.hasAutoReloadBudget()).toBe(true)
  })

  it('falls back to the generic page once the reload budget is spent', async () => {
    for (let i = 0; i < 3; i++) networkResilience.recordAutoReload()
    global.fetch = vi
      .fn()
      .mockResolvedValue({ ok: true }) as unknown as typeof fetch

    render(<ProdFatalErrorPage error={chunkError} />)

    expect(screen.getByText('Something went wrong')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(60000))
    expect(reloadPage).not.toHaveBeenCalled()
  })

  it('shows the generic page and does not auto reload for other errors', async () => {
    render(
      <ProdFatalErrorPage
        error={new TypeError("Cannot read properties of null (reading 'id')")}
      />
    )

    expect(screen.getByText('Something went wrong')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(60000))
    expect(reloadPage).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Reload page' }))
    expect(reloadPage).toHaveBeenCalledTimes(1)
  })
})
