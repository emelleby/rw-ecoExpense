import type { TripsForReview } from 'types/graphql'

import { Link, routes } from '@cedarjs/router'
import type { CellFailureProps, CellSuccessProps } from '@cedarjs/web'
import { useMutation } from '@cedarjs/web'
import { toast } from '@cedarjs/web/toast'

import { Button } from 'src/components/ui/Button'
import PageLoading from 'src/components/ui/PageLoading'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from 'src/components/ui/Table'

export const QUERY = gql`
  query TripsForReview($status: ReimbursementStatus) {
    tripsForReview(status: $status) {
      id
      name
      startDate
      endDate
      reimbursementStatus
      user {
        id
        firstName
        lastName
        email
      }
    }
  }
`

const APPROVE = gql`
  mutation ApproveReimbursement($id: Int!) {
    approveReimbursement(id: $id) {
      id
    }
  }
`

const REJECT = gql`
  mutation RejectReimbursement($id: Int!, $reason: String!) {
    rejectReimbursement(id: $id, reason: $reason) {
      id
    }
  }
`

export const Loading = PageLoading

export const Empty = () => (
  <div className="p-4">No requests waiting for review.</div>
)

export const Failure = ({ error }: CellFailureProps) => (
  <div className="rw-cell-error">{error?.message}</div>
)

export const Success = ({
  tripsForReview,
}: CellSuccessProps<TripsForReview>) => {
  const opts = {
    onCompleted: () => toast.success('Done'),
    onError: (e) => toast.error(e.message),
    refetchQueries: [{ query: QUERY, variables: { status: 'PENDING' } }],
    awaitRefetchQueries: true,
  }
  const [approve] = useMutation(APPROVE, opts)
  const [reject] = useMutation(REJECT, opts)

  const onReject = (id: number) => {
    // ponytail: window.prompt instead of a dialog component; swap if the UX needs it
    const reason = window.prompt('Reason for rejecting this request?')
    if (reason?.trim()) reject({ variables: { id, reason } })
  }

  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Trip</TableHead>
            <TableHead>Member</TableHead>
            <TableHead>Dates</TableHead>
            <TableHead>Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tripsForReview.map((t) => (
            <TableRow key={t.id}>
              <TableCell>
                <Link
                  to={routes.tripReport({ id: t.id })}
                  className="underline"
                >
                  {t.name}
                </Link>
              </TableCell>
              <TableCell>
                {[t.user.firstName, t.user.lastName]
                  .filter(Boolean)
                  .join(' ') || t.user.email}
              </TableCell>
              <TableCell>
                {t.startDate.slice(0, 10)} – {t.endDate.slice(0, 10)}
              </TableCell>
              <TableCell className="space-x-2">
                <Button
                  size="sm"
                  onClick={() => approve({ variables: { id: t.id } })}
                >
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => onReject(t.id)}
                >
                  Reject
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
