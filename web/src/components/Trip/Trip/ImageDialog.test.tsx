import userEvent from '@testing-library/user-event'

import {
  mockGraphQLMutation,
  render,
  screen,
  waitFor,
} from '@cedarjs/testing/web'
import { toast } from '@cedarjs/web/toast'

import ImageDialog from './ImageDialog'

jest.mock('@cedarjs/web/toast', () => {
  return {
    toast: { success: jest.fn(), error: jest.fn() },
    Toaster: () => null,
  }
})

// pdfjs is not needed for image receipts and does not load under jsdom
jest.mock('src/components/ReceiptPreview/ReceiptPreview', () => ({
  __esModule: true,
  default: ({ url }: { url: string }) => <img src={url} alt="Receipt" />,
}))

const GCS_URL =
  'https://storage.googleapis.com/ecoexpense-receipts/receipts/pending/test-uuid.png'

const expense = {
  id: 42,
  category: 'Accommodation',
  description: 'Hotel Oslo',
  date: '2026-12-01T00:00:00.000Z',
  amount: 1500,
}

describe('ImageDialog', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('shows View when the expense has a receipt', () => {
    render(<ImageDialog imageUrl={GCS_URL} expense={expense} canUpload />)

    expect(screen.getByRole('button', { name: 'View' })).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /upload/i })
    ).not.toBeInTheDocument()
  })

  it('shows a dash when there is no receipt and it cannot be uploaded', () => {
    render(<ImageDialog expense={expense} canUpload={false} />)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('uploads a receipt to the expense it names', async () => {
    let attachVariables: Record<string, unknown> | undefined
    mockGraphQLMutation('CreateUploadUrlMutation', {
      createUploadUrl: {
        uploadUrl: 'https://signed.url/put',
        fileUrl: GCS_URL,
        fileName: 'receipts/pending/test-uuid.png',
      },
    })
    mockGraphQLMutation('AttachReceiptMutation', (variables) => {
      attachVariables = variables
      return { updateExpense: { __typename: 'Expense', id: 42 } }
    })
    const realFetch = global.fetch
    global.fetch = jest.fn(((input: RequestInfo, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        return Promise.resolve({ ok: true })
      }
      return realFetch(input, init)
    }) as typeof fetch) as jest.Mock

    render(<ImageDialog expense={expense} canUpload />)
    await userEvent.click(screen.getByRole('button', { name: /upload/i }))

    // The dialog says which expense the receipt goes to
    expect(screen.getByText('Hotel Oslo')).toBeInTheDocument()
    expect(screen.getByText('Accommodation')).toBeInTheDocument()
    const save = screen.getByRole('button', { name: 'Save receipt' })
    expect(save).toBeDisabled()

    const file = new File(['image-data'], 'receipt.png', { type: 'image/png' })
    await userEvent.upload(screen.getByTestId('file-input'), file)
    await waitFor(() => expect(save).toBeEnabled())

    await userEvent.click(save)
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('Receipt saved')
    )
    expect(attachVariables).toEqual({
      id: 42,
      input: {
        receipt: {
          url: GCS_URL,
          fileName: 'receipt.png',
          fileType: 'image/png',
        },
      },
    })

    global.fetch = realFetch
  })
})
