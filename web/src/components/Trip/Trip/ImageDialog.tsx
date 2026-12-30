import React, { useState } from 'react'

import { Loader2, UploadIcon } from 'lucide-react'

import { TypedDocumentNode, useMutation } from '@cedarjs/web'
import { toast } from '@cedarjs/web/toast'

import UploadReciepts from 'src/components/Expense/ExpenseForm/UploadReciepts'
import { QUERY as EXPENSES_QUERY } from 'src/components/Expense/ExpensesCell'
import ReceiptPreview from 'src/components/ReceiptPreview/ReceiptPreview'
import { QUERY as TRIP_QUERY } from 'src/components/Trip/TripCell/TripCell'
import { Button } from 'src/components/ui/Button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from 'src/components/ui/Dialog'
import { formatCurrency } from 'src/lib/formatters'

const ATTACH_RECEIPT_MUTATION: TypedDocumentNode = gql`
  mutation AttachReceiptMutation($id: Int!, $input: UpdateExpenseInput!) {
    updateExpense(id: $id, input: $input) {
      ... on Expense {
        id
      }
      ... on ExpenseValidationError {
        message
      }
    }
  }
`

export interface ReceiptExpense {
  id: number | string
  category: string
  description: string
  date: string
  amount: number
}

interface ImageDialogProps {
  imageUrl?: string | null // URL of the receipt, if the expense has one
  expense: ReceiptExpense
  // Whether a missing receipt can be uploaded (owner, trip still open)
  canUpload?: boolean
}

const expenseLabel = (expense: ReceiptExpense) =>
  [
    expense.description || expense.category,
    new Date(expense.date).toLocaleDateString(),
    `${formatCurrency(expense.amount)} NOK`,
  ].join(' · ')

const ViewReceiptDialog = ({
  imageUrl,
  expense,
}: {
  imageUrl: string
  expense: ReceiptExpense
}) => {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          View
        </Button>
      </DialogTrigger>
      {/* Long receipts scroll inside the dialog instead of running off-screen */}
      <DialogContent className="max-h-[90vh] grid-rows-[auto_auto_minmax(0,1fr)]">
        <DialogTitle>Receipt</DialogTitle>
        <DialogDescription>{expenseLabel(expense)}</DialogDescription>
        <div className="-mx-2 overflow-y-auto px-2 sm:-mx-6 sm:px-6">
          <ReceiptPreview
            url={imageUrl}
            className="mx-auto h-auto max-w-full rounded-md shadow-lg"
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}

const UploadReceiptDialog = ({ expense }: { expense: ReceiptExpense }) => {
  const [isOpen, setIsOpen] = useState(false)
  const [receiptUrl, setReceiptUrl] = useState('')
  const [fileName, setFileName] = useState('')
  const [fileType, setFileType] = useState('')

  const [attachReceipt, { loading }] = useMutation(ATTACH_RECEIPT_MUTATION, {
    // Active queries only: the trip page or the expenses list
    refetchQueries: [TRIP_QUERY, EXPENSES_QUERY],
    awaitRefetchQueries: true,
  })

  const reset = () => {
    setReceiptUrl('')
    setFileName('')
    setFileType('')
  }

  const onSave = async () => {
    try {
      const { data } = await attachReceipt({
        variables: {
          id: Number(expense.id),
          input: { receipt: { url: receiptUrl, fileName, fileType } },
        },
      })
      if (data?.updateExpense && 'message' in data.updateExpense) {
        toast.error(data.updateExpense.message)
        return
      }
      toast.success('Receipt saved')
      reset()
      setIsOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save')
    }
  }

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        // Closing before saving leaves the upload unsaved; it is cleaned up
        // like any other abandoned upload.
        if (!open) reset()
        setIsOpen(open)
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <UploadIcon />
          Upload
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] grid-rows-[auto_auto_minmax(0,1fr)_auto]">
        <DialogTitle>Upload receipt</DialogTitle>
        <DialogDescription>
          The receipt will be added to this expense:
        </DialogDescription>
        <div className="-mx-2 space-y-4 overflow-y-auto px-2 sm:-mx-6 sm:px-6">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md border bg-muted/50 p-3 text-sm">
            <dt className="text-muted-foreground">Description</dt>
            <dd>{expense.description || '—'}</dd>
            <dt className="text-muted-foreground">Category</dt>
            <dd>{expense.category}</dd>
            <dt className="text-muted-foreground">Date</dt>
            <dd>{new Date(expense.date).toLocaleDateString()}</dd>
            <dt className="text-muted-foreground">Amount</dt>
            <dd>{formatCurrency(expense.amount)} NOK</dd>
          </dl>
          <UploadReciepts
            receiptUrl={receiptUrl}
            fileName={fileName}
            fileType={fileType}
            setReceiptUrl={setReceiptUrl}
            setFileName={setFileName}
            setFileType={setFileType}
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            type="button"
            onClick={() => {
              reset()
              setIsOpen(false)
            }}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={onSave}
            disabled={!receiptUrl || loading}
            aria-busy={loading}
          >
            {loading && <Loader2 className="animate-spin" />}
            Save receipt
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

const ImageDialog: React.FC<ImageDialogProps> = ({
  imageUrl,
  expense,
  canUpload = false,
}) => {
  if (imageUrl) {
    return <ViewReceiptDialog imageUrl={imageUrl} expense={expense} />
  }
  if (canUpload) {
    return <UploadReceiptDialog expense={expense} />
  }
  return <span className="px-3 text-sm text-muted-foreground">—</span>
}

export default ImageDialog
