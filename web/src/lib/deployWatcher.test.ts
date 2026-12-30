import { gHistory } from '@cedarjs/router/dist/history'

import { entryScriptOf, installDeployWatcher } from './deployWatcher'

const indexHtml = (entry: string) =>
  `<!DOCTYPE html><html><head><script type="module" crossorigin src="${entry}"></script></head></html>`

describe('entryScriptOf', () => {
  it('finds the built entry script', () => {
    expect(entryScriptOf(indexHtml('/assets/index-UPuGnWPt.js'))).toBe(
      '/assets/index-UPuGnWPt.js'
    )
  })

  it('returns null for a page without one', () => {
    expect(entryScriptOf('<html><body>dev</body></html>')).toBeNull()
  })
})

describe('installDeployWatcher', () => {
  let reload: jest.Mock

  beforeAll(() => {
    reload = jest.fn()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, origin: 'http://localhost', reload },
    })
    const script = document.createElement('script')
    script.type = 'module'
    script.src = 'http://localhost/assets/index-OLD.js'
    document.head.appendChild(script)
  })

  it('reloads on the next page change once a new deploy is live', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        text: async () => indexHtml('/assets/index-OLD.js'),
      })
      .mockResolvedValueOnce({
        ok: true,
        text: async () => indexHtml('/assets/index-NEW.js'),
      })
    global.fetch = fetchMock as unknown as typeof fetch

    installDeployWatcher()

    // Same build: page changes stay client-side.
    window.dispatchEvent(new Event('online'))
    await new Promise((r) => setTimeout(r, 0))
    expect(fetchMock).toHaveBeenCalledWith('http://localhost/', {
      cache: 'no-store',
    })
    gHistory.navigate('/one')
    expect(reload).not.toHaveBeenCalled()

    // New build found: nothing happens until the user changes page.
    window.dispatchEvent(new Event('online'))
    await new Promise((r) => setTimeout(r, 0))
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(reload).not.toHaveBeenCalled()

    gHistory.navigate('/two')
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
