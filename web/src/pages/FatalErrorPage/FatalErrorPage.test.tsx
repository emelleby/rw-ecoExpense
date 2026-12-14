import { act, fireEvent, render, screen } from '@redwoodjs/testing/web'

import { ProdFatalErrorPage } from './FatalErrorPage'

describe('ProdFatalErrorPage', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it('reloads by itself once the connection is back after a network error', async () => {
    const fetchMock = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue({ ok: true })
    global.fetch = fetchMock as unknown as typeof fetch
    const onReload = jest.fn()

    render(
      <ProdFatalErrorPage
        error={
          new TypeError(
            'Failed to fetch dynamically imported module: /assets/HomePage.js'
          )
        }
        onReload={onReload}
      />
    )

    expect(screen.getByText('Reconnecting…')).toBeInTheDocument()
    await act(() => jest.advanceTimersByTimeAsync(1000))
    expect(onReload).not.toHaveBeenCalled()
    await act(() => jest.advanceTimersByTimeAsync(2000))
    expect(onReload).toHaveBeenCalledTimes(1)
  })

  it('shows the generic page and does not auto reload for other errors', async () => {
    const onReload = jest.fn()
    render(
      <ProdFatalErrorPage
        error={new TypeError("Cannot read properties of null (reading 'id')")}
        onReload={onReload}
      />
    )

    expect(screen.getByText('Something went wrong')).toBeInTheDocument()
    await act(() => jest.advanceTimersByTimeAsync(60000))
    expect(onReload).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Reload page' }))
    expect(onReload).toHaveBeenCalledTimes(1)
  })
})
