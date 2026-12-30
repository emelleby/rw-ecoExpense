import { TypedDocumentNode, useMutation } from '@cedarjs/web'
import { toast } from '@cedarjs/web/toast'

import { QUERY } from 'src/components/Trip/TripCell/TripCell'
import { Badge } from 'src/components/ui/Badge'
import { Button } from 'src/components/ui/Button'
import { formatEnum } from 'src/lib/formatters'

import { ExpenseTable } from './ExpenseTable'

type ExpenseCategory =
  | 'Accommodation'
  | 'Car distance-based'
  | 'Fuel Expenses'
  | 'Flights'
  | 'Other Miscellaneous'
  | 'Groceries'

interface Expense {
  id: string
  category: ExpenseCategory
  amount: number
  emissions: number
  date: string
  description: string
  imageUrl: string
}

interface ExpenseDetailsProps {
  data: Expense[]
  reimbursementStatus: string
  rejectionReason?: string | null
  tripId: number
  isOwner?: boolean
}
const Update_Reimbursement_Status: TypedDocumentNode = gql`
  mutation WithdrawReimbursementRequest($id: Int!) {
    withdrawReimbursementRequest(id: $id) {
      id
    }
  }
`

// Add this helper function above your component
const getBadgeVariant = (status: string) => {
  switch (status) {
    case 'REIMBURSED':
      return 'success'
    case 'PENDING':
      return 'warning'
    case 'NOT_REQUESTED':
    case 'REJECTED':
      return 'destructive'
    default:
      return 'default'
  }
}

export function ExpenseDetails({
  data,
  reimbursementStatus,
  rejectionReason,
  tripId,
  isOwner = true,
}: ExpenseDetailsProps) {
  console.log('Expense Details Data:', data)
  const showReimburseButton =
    isOwner &&
    ['NOT_REQUESTED', 'REJECTED'].includes(reimbursementStatus) &&
    data.length > 0
  console.log('Data in Table; ', data)

  // TODO
  const [updateReimbursementStatus] = useMutation(Update_Reimbursement_Status, {
    onCompleted: () => {
      toast.success('Trip updated')
      //navigate(routes.trips())
    },
    onError: (error) => {
      toast.error(error.message)
    },

    refetchQueries: [QUERY], // refetch the open trip with its own $id
    awaitRefetchQueries: true,
  })
  const handleOpenTrip = async (tripId: number) => {
    try {
      const data = await updateReimbursementStatus({
        variables: { id: tripId },
      })

      console.log(data)
    } catch (error) {
      console.log(error)
    }
  }

  return (
    <div className="mx-auto w-full space-y-4">
      <div className="flex items-center justify-between px-2">
        <div>
          <p className="text-muted-foreground">
            A list of all expenses for the trip
          </p>
        </div>

        <div className="flex items-center gap-x-2">
          <Badge
            variant={getBadgeVariant(reimbursementStatus)}
            className="ml-3 text-nowrap"
          >
            {formatEnum(reimbursementStatus)}
          </Badge>
          <Button
            variant="outline"
            size="sm"
            disabled={!isOwner || reimbursementStatus !== 'PENDING'}
            onClick={() => handleOpenTrip(tripId)}
          >
            Open
          </Button>
        </div>
      </div>

      {reimbursementStatus === 'REJECTED' && (
        <p className="px-2 text-destructive">Rejected: {rejectionReason}</p>
      )}

      <ExpenseTable
        data={data}
        showReimburseButton={showReimburseButton}
        tripId={tripId}
        tripStatus={reimbursementStatus}
        isOwner={isOwner}
      />
    </div>
  )
}
