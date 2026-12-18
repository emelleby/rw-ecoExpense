import userEvent from '@testing-library/user-event'

import { Form, Submit, useForm } from '@cedarjs/forms'
import { render, screen, waitFor } from '@cedarjs/testing/web'

import { ExchangeRateField } from './ExchangeRateField'

const Harness = ({ onSubmit }: { onSubmit: (d: unknown) => void }) => {
  const formMethods = useForm()
  return (
    <Form formMethods={formMethods} onSubmit={onSubmit}>
      <ExchangeRateField formMethods={formMethods} onRateChange={() => {}} />
      <Submit>Save</Submit>
    </Form>
  )
}

describe('ExchangeRateField', () => {
  it.each(['11,25', '11.25'])('parses %s as 11.25', async (typed) => {
    const onSubmit = jest.fn()
    render(<Harness onSubmit={onSubmit} />)
    const user = userEvent.setup()
    await user.type(screen.getByTestId('exchange-rate-input'), typed)
    await user.click(screen.getByText('Save'))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0]).toEqual({ exchangeRate: 11.25 })
  })

  it('rejects zero', async () => {
    const onSubmit = jest.fn()
    render(<Harness onSubmit={onSubmit} />)
    const user = userEvent.setup()
    await user.type(screen.getByTestId('exchange-rate-input'), '0')
    await user.click(screen.getByText('Save'))
    expect(await screen.findByText(/greater than 0/)).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })
})
