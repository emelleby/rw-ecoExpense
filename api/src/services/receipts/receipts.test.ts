import type { Mock } from 'vitest'

vi.mock('uuid', () => ({
  v4: () => 'test-uuid-1234',
}))

vi.mock('src/lib/storage', () => ({
  storage: {
    bucket: vi.fn(),
  },
  bucketName: 'ecoexpense-receipts',
}))

import { ForbiddenError, SyntaxError } from '@cedarjs/graphql-server'

import type { CurrentUser } from 'src/lib/auth'
import { db } from 'src/lib/db'
import { storage } from 'src/lib/storage'

import { withoutPromiseTypes, signInAs } from '../../lib/authz.testHelpers'

import {
  receipts,
  receipt,
  createReceipt,
  createUploadUrl,
  deleteReceipt,
  finalizePendingReceipt,
} from './receipts'

// The service passes `input` straight through to Prisma; the one-to-one
// link needs expenseId even though the SDL ReceiptInput omits it.
const receiptInput = (
  input: Record<string, unknown>
): Parameters<typeof createReceipt>[0]['input'] => input as never

const mockBucket = storage.bucket as Mock
const mockFile = {
  getSignedUrl: vi.fn(),
  delete: vi.fn(),
  copy: vi.fn(),
}
const file = vi.fn((_path: string) => mockFile)

// deleteReceipt removes what the database points at, so tests choose it here
const storedAs = (receipt: { id: number }, url: string) =>
  db.receipt.update({ where: { id: receipt.id }, data: { url } })

describe('receipts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockBucket.mockReturnValue({ file })
  })

  scenario('authz', 'returns all receipts', async (scenario) => {
    signInAs(scenario.user.memberA1)

    const result = await receipts()

    expect(withoutPromiseTypes(result).map((r) => r.id)).toEqual([
      scenario.receipt.draftA1.id,
    ])
  })

  scenario('authz', 'returns a single receipt', async (scenario) => {
    signInAs(scenario.user.memberA1)

    const result = await receipt({ id: scenario.receipt.draftA1.id })

    expect(result).toEqual(scenario.receipt.draftA1)
  })

  scenario('authz', 'creates a receipt', async (scenario) => {
    signInAs(scenario.user.memberA1)
    // Receipt.one occupies its expense (one-to-one); free it first
    await db.receipt.delete({ where: { id: scenario.receipt.draftA1.id } })

    const result = await createReceipt({
      input: receiptInput({
        url: 'String',
        fileName: 'String',
        fileType: 'String',
        expenseId: scenario.receipt.draftA1.expenseId,
        updatedAt: '2024-12-08T17:55:56.485Z',
      }),
    })

    expect(result.url).toEqual('String')
    expect(result.fileName).toEqual('String')
    expect(result.fileType).toEqual('String')
    expect(result.expenseId).toEqual(scenario.receipt.draftA1.expenseId)
    expect(result.updatedAt).toEqual(new Date('2024-12-08T17:55:56.485Z'))
  })
})

describe('createUploadUrl', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockBucket.mockReturnValue({ file })
    mockCurrentUser({ dbUserId: 1, status: 'ACTIVE' } as CurrentUser)
  })

  it('returns a signed upload URL and public URL for an image', async () => {
    mockFile.getSignedUrl.mockResolvedValueOnce(['https://signed.url/put'])

    const result = await createUploadUrl({ contentType: 'image/jpeg' })

    expect(result).toEqual({
      uploadUrl: 'https://signed.url/put',
      fileUrl:
        'https://storage.googleapis.com/ecoexpense-receipts/receipts/pending/test-uuid-1234.jpeg',
      fileName: 'receipts/pending/test-uuid-1234.jpeg',
    })
  })

  it('requests a v4 write URL with the given content type and a 15 minute expiry', async () => {
    mockFile.getSignedUrl.mockResolvedValueOnce(['https://signed.url/put'])

    await createUploadUrl({ contentType: 'image/png' })

    expect(mockFile.getSignedUrl).toHaveBeenCalledTimes(1)
    const [options] = mockFile.getSignedUrl.mock.calls[0]
    expect(options.version).toEqual('v4')
    expect(options.action).toEqual('write')
    expect(options.contentType).toEqual('image/png')
    expect(options.expires).toBeGreaterThan(Date.now() + 14 * 60 * 1000)
    expect(options.expires).toBeLessThanOrEqual(Date.now() + 15 * 60 * 1000)
  })

  it('uses the pdf extension for PDF uploads', async () => {
    mockFile.getSignedUrl.mockResolvedValueOnce(['https://signed.url/put'])

    const result = await createUploadUrl({ contentType: 'application/pdf' })

    expect(result.fileName).toEqual('receipts/pending/test-uuid-1234.pdf')
    expect(result.fileUrl).toContain('/receipts/pending/test-uuid-1234.pdf')
  })

  it('rejects unsupported content types', async () => {
    await expect(
      createUploadUrl({ contentType: 'text/plain' })
    ).rejects.toThrow('Only images and PDFs can be uploaded as receipts')
    expect(mockFile.getSignedUrl).not.toHaveBeenCalled()
  })
})

describe('finalizePendingReceipt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockBucket.mockReturnValue({ file })
    mockFile.copy.mockResolvedValue([{}])
    mockFile.delete.mockResolvedValue([{}])
  })

  it('copies a pending object to the permanent prefix and deletes the pending one', async () => {
    const result = await finalizePendingReceipt(
      'https://storage.googleapis.com/ecoexpense-receipts/receipts/pending/abc.png'
    )

    expect(result).toEqual(
      'https://storage.googleapis.com/ecoexpense-receipts/receipts/abc.png'
    )
    expect(mockFile.copy).toHaveBeenCalledTimes(1)
    expect(mockFile.delete).toHaveBeenCalledWith({ ignoreNotFound: true })
  })

  it('passes through URLs outside the pending prefix', async () => {
    const url =
      'https://storage.googleapis.com/ecoexpense-receipts/receipts/old.png'

    const result = await finalizePendingReceipt(url)

    expect(result).toEqual(url)
    expect(mockFile.copy).not.toHaveBeenCalled()
    expect(mockFile.delete).not.toHaveBeenCalled()
  })

  it('throws a friendly error when the pending object is already gone', async () => {
    mockFile.copy.mockRejectedValueOnce({ code: 404 })

    const promise = finalizePendingReceipt(
      'https://storage.googleapis.com/ecoexpense-receipts/receipts/pending/abc.png'
    )
    await expect(promise).rejects.toThrow(
      'The uploaded receipt has expired and must be uploaded again'
    )
    await expect(promise).rejects.toBeInstanceOf(SyntaxError)
  })

  it('rethrows non-404 copy failures', async () => {
    mockFile.copy.mockRejectedValueOnce(new Error('storage down'))

    await expect(
      finalizePendingReceipt(
        'https://storage.googleapis.com/ecoexpense-receipts/receipts/pending/abc.png'
      )
    ).rejects.toThrow('storage down')
  })

  it('still returns the final URL when deleting the pending object fails', async () => {
    mockFile.delete.mockRejectedValueOnce(new Error('delete failed'))

    const result = await finalizePendingReceipt(
      'https://storage.googleapis.com/ecoexpense-receipts/receipts/pending/abc.png'
    )

    expect(result).toEqual(
      'https://storage.googleapis.com/ecoexpense-receipts/receipts/abc.png'
    )
  })
})

describe('deleteReceipt', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockBucket.mockReturnValue({ file })
  })

  scenario(
    'authz',
    'deletes the storage object and the DB row for a GCS receipt',
    async (scenario) => {
      signInAs(scenario.user.memberA1)
      await storedAs(
        scenario.receipt.draftA1,
        'https://storage.googleapis.com/ecoexpense-receipts/receipts/abc.jpg'
      )
      mockFile.delete.mockResolvedValueOnce([{}])

      const result = await deleteReceipt({
        id: scenario.receipt.draftA1.id,
        url: 'https://storage.googleapis.com/ecoexpense-receipts/receipts/abc.jpg',
      })

      expect(mockFile.delete).toHaveBeenCalledWith({ ignoreNotFound: true })
      expect(result).toEqual({
        id: scenario.receipt.draftA1.id,
        success: true,
      })
      const deleted = await receipt({ id: scenario.receipt.draftA1.id })
      expect(deleted).toEqual(null)
    }
  )

  scenario(
    'authz',
    'strips query strings from the URL before deleting the object',
    async (scenario) => {
      signInAs(scenario.user.memberA1)
      await storedAs(
        scenario.receipt.draftA1,
        'https://storage.googleapis.com/ecoexpense-receipts/receipts/abc.jpg?X-Goog-Signature=sig'
      )
      mockFile.delete.mockResolvedValueOnce([{}])

      await deleteReceipt({
        id: scenario.receipt.draftA1.id,
        url: 'https://storage.googleapis.com/ecoexpense-receipts/receipts/abc.jpg?X-Goog-Signature=sig',
      })

      expect(mockBucket).toHaveBeenCalledWith('ecoexpense-receipts')
      expect(mockFile.delete).toHaveBeenCalledTimes(1)
    }
  )

  scenario(
    'authz',
    'still deletes the DB row when the storage object cannot be deleted',
    async (scenario) => {
      signInAs(scenario.user.memberA1)
      await storedAs(
        scenario.receipt.draftA1,
        'https://storage.googleapis.com/ecoexpense-receipts/receipts/abc.jpg'
      )
      mockFile.delete.mockRejectedValueOnce(new Error('storage down'))

      const result = await deleteReceipt({
        id: scenario.receipt.draftA1.id,
        url: 'https://storage.googleapis.com/ecoexpense-receipts/receipts/abc.jpg',
      })

      expect(result.success).toEqual(true)
      const deleted = await receipt({ id: scenario.receipt.draftA1.id })
      expect(deleted).toEqual(null)
    }
  )

  scenario(
    'authz',
    'skips storage deletion for legacy Filestack URLs',
    async (scenario) => {
      signInAs(scenario.user.memberA1)
      await storedAs(
        scenario.receipt.draftA1,
        'https://cdn.filestackcontent.com/AbCdEf123'
      )
      const result = await deleteReceipt({
        id: scenario.receipt.draftA1.id,
        url: 'https://cdn.filestackcontent.com/AbCdEf123',
      })

      expect(mockFile.delete).not.toHaveBeenCalled()
      expect(result.success).toEqual(true)
      const deleted = await receipt({ id: scenario.receipt.draftA1.id })
      expect(deleted).toEqual(null)
    }
  )

  it('only deletes the storage object when the receipt was not saved yet', async () => {
    mockFile.delete.mockResolvedValueOnce([{}])

    const result = await deleteReceipt({
      id: 0,
      url: 'https://storage.googleapis.com/ecoexpense-receipts/receipts/pending/unsaved.jpg',
    })

    expect(mockFile.delete).toHaveBeenCalledWith({ ignoreNotFound: true })
    expect(result).toEqual({ success: true })
    expect(result.id).toBeUndefined()
  })

  it('does not touch storage when the url is empty', async () => {
    const result = await deleteReceipt({ id: 0, url: '' })

    expect(mockFile.delete).not.toHaveBeenCalled()
    expect(result.success).toEqual(true)
  })
})

describe('access', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockBucket.mockReturnValue({ file })
  })

  scenario(
    'authz',
    "a member cannot list other members' receipts",
    async (s) => {
      signInAs(s.user.memberA2)

      expect(await receipts()).toEqual([])
    }
  )

  scenario(
    'authz',
    "a member cannot read another member's receipt",
    async (s) => {
      signInAs(s.user.memberA2)

      expect(await receipt({ id: s.receipt.draftA1.id })).toEqual(null)
    }
  )

  scenario(
    'authz',
    "a member cannot delete another member's receipt",
    async (s) => {
      signInAs(s.user.memberA2)

      await expect(
        deleteReceipt({
          id: s.receipt.draftA1.id,
          url: 'https://storage.googleapis.com/ecoexpense-receipts/receipts/a1.pdf',
        })
      ).rejects.toThrow(ForbiddenError)

      signInAs(s.user.memberA1)
      expect(await receipt({ id: s.receipt.draftA1.id })).not.toEqual(null)
    }
  )

  scenario(
    'authz',
    "deleting another member's receipt leaves the stored file alone",
    async (s) => {
      signInAs(s.user.memberA2)

      await expect(
        deleteReceipt({
          id: s.receipt.draftA1.id,
          url: 'https://storage.googleapis.com/ecoexpense-receipts/receipts/a1.pdf',
        })
      ).rejects.toThrow(ForbiddenError)

      expect(mockFile.delete).not.toHaveBeenCalled()
    }
  )

  scenario(
    'authz',
    'deleting my receipt removes the file the database points at, not the URL I send',
    async (s) => {
      signInAs(s.user.memberA1)

      await deleteReceipt({
        id: s.receipt.draftA1.id,
        url: 'https://storage.googleapis.com/ecoexpense-receipts/receipts/someone-elses.pdf',
      })

      expect(file).toHaveBeenCalledWith('receipts/a1.pdf')
      expect(file).not.toHaveBeenCalledWith('receipts/someone-elses.pdf')
    }
  )

  scenario(
    'authz',
    'an unsaved upload can only be discarded from the pending folder',
    async (s) => {
      signInAs(s.user.memberA1)

      await deleteReceipt({
        id: 0,
        url: 'https://storage.googleapis.com/ecoexpense-receipts/receipts/abc.pdf',
      })
      expect(mockFile.delete).not.toHaveBeenCalled()

      await deleteReceipt({
        id: 0,
        url: 'https://storage.googleapis.com/ecoexpense-receipts/receipts/pending/abc.pdf',
      })
      expect(file).toHaveBeenCalledWith('receipts/pending/abc.pdf')
    }
  )

  scenario(
    'authz',
    "a member cannot attach a receipt to another member's expense",
    async (s) => {
      signInAs(s.user.memberA2)

      await expect(
        createReceipt({
          input: receiptInput({
            url: 'x',
            fileName: 'x',
            fileType: 'x',
            expenseId: s.expense.pendingA1.id,
          }),
        })
      ).rejects.toThrow(ForbiddenError)
    }
  )

  scenario(
    'authz',
    'a disguised URL cannot discard a saved file',
    async (s) => {
      signInAs(s.user.memberA2)

      await deleteReceipt({
        id: 0,
        url: 'https://storage.googleapis.com/ecoexpense-receipts/receipts/victim.pdf?https://storage.googleapis.com/ecoexpense-receipts/receipts/pending/',
      })

      expect(mockFile.delete).not.toHaveBeenCalled()
    }
  )

  scenario(
    'authz',
    'saving a disguised URL leaves the saved file alone',
    async () => {
      await finalizePendingReceipt(
        'https://storage.googleapis.com/ecoexpense-receipts/receipts/victim.pdf?https://storage.googleapis.com/ecoexpense-receipts/receipts/pending/'
      )

      expect(mockFile.delete).not.toHaveBeenCalled()
    }
  )

  scenario(
    'authz',
    "an admin can read a member's receipt in their organization",
    async (s) => {
      signInAs(s.user.adminA)

      expect((await receipt({ id: s.receipt.draftA1.id })).fileName).toEqual(
        'a1.pdf'
      )
    }
  )

  scenario(
    'authz',
    'the owner cannot attach a receipt to an expense on a trip waiting for approval',
    async (s) => {
      signInAs(s.user.memberA1)

      await expect(
        createReceipt({
          input: receiptInput({
            url: 'x',
            fileName: 'x',
            fileType: 'x',
            expenseId: s.expense.pendingA1.id,
          }),
        })
      ).rejects.toThrow('Cannot modify a trip that is pending')
    }
  )

  scenario('authz', 'a pending user cannot get an upload link', async (s) => {
    signInAs(s.user.pendingA)
    mockFile.getSignedUrl.mockResolvedValueOnce(['https://signed.url/put'])

    await expect(createUploadUrl({ contentType: 'image/png' })).rejects.toThrow(
      'Your membership is not active'
    )
  })

  scenario('authz', 'a pending user cannot list receipts', async (s) => {
    signInAs(s.user.pendingA)

    await expect(async () => receipts()).rejects.toThrow(
      'Your membership is not active'
    )
  })

  scenario(
    'authz',
    'a user from another organization cannot read a receipt',
    async (s) => {
      signInAs(s.user.adminB)

      expect(await receipt({ id: s.receipt.draftA1.id })).toEqual(null)
    }
  )

  scenario('authz', "an admin cannot delete a member's receipt", async (s) => {
    signInAs(s.user.adminA)

    await expect(
      deleteReceipt({ id: s.receipt.draftA1.id, url: 'x' })
    ).rejects.toThrow(ForbiddenError)

    expect(mockFile.delete).not.toHaveBeenCalled()
    expect(await receipt({ id: s.receipt.draftA1.id })).not.toEqual(null)
  })

  scenario(
    'authz',
    'the owner cannot delete a receipt once the trip was reimbursed',
    async (s) => {
      await db.trip.update({
        where: { id: s.trip.draftA1.id },
        data: { reimbursementStatus: 'REIMBURSED' },
      })
      signInAs(s.user.memberA1)

      await expect(
        deleteReceipt({ id: s.receipt.draftA1.id, url: 'x' })
      ).rejects.toThrow('Cannot modify a trip that is reimbursed')

      expect(await receipt({ id: s.receipt.draftA1.id })).not.toEqual(null)
    }
  )

  // <slices>
})
