import { act, render, screen } from '@cedarjs/testing/web'

import OfflineBanner from './OfflineBanner'

describe('OfflineBanner', () => {
  it('shows while the browser is offline and hides when it is back', () => {
    render(<OfflineBanner />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByRole('status')).toHaveTextContent('You are offline')

    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
