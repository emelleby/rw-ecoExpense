import { useState } from 'react'

import { MoreHorizontal } from 'lucide-react'
import type { DeleteExpenseMutationVariables } from 'types/graphql'

import { navigate, routes } from '@cedarjs/router'
import { useMutation } from '@cedarjs/web'
import { toast } from '@cedarjs/web/toast'

import { QUERY as EXPENSES_QUERY } from 'src/components/Expense/ExpensesCell'
import { QUERY as TRIP_QUERY } from 'src/components/Trip/TripCell/TripCell'
import { Button } from 'src/components/ui/Button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from 'src/components/ui/DropdownMenu'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from 'src/components/ui/Tooltip'

const DELETE_EXPENSE_MUTATION = gql`
  mutation DeleteExpenseMutation($id: Int!) {
    deleteExpense(id: $id) {
      ... on Expense {
        id
      }
      ... on ExpenseValidationError {
        message
      }
    }
  }
`

interface ExpenseActionsProps {
  id: DeleteExpenseMutationVariables['id']
  tripStatus: string
  isOwner?: boolean
}

const isExpenseEditable = (tripStatus: string) => {
  return ['NOT_REQUESTED', 'REJECTED'].includes(tripStatus)
}

export function ExpenseActions({
  id,
  tripStatus,
  isOwner = true,
}: ExpenseActionsProps) {
  const [open, setOpen] = useState(false)
  const [deleteExpense] = useMutation(DELETE_EXPENSE_MUTATION, {
    onCompleted: (data) => {
      if ('message' in data.deleteExpense) {
        // This is a validation error
        toast.error(data.deleteExpense.message)
      } else {
        toast.success('Expense deleted')
      }
    },
    onError: (error) => {
      toast.error(error.message)
    },
    // Drop the deleted expense from the cache right away, so every table that
    // lists it (the trip page, the expenses list) loses the row
    update: (cache, { data }) => {
      if (!data || 'message' in data.deleteExpense) return
      cache.evict({ id: cache.identify({ __typename: 'Expense', id }) })
      cache.gc()
    },
    // Then refetch whichever of those pages is open, so trip totals and
    // charts are recalculated. Documents (not { query }) refetch only active
    // queries, each with its own variables, such as the trip's $id.
    refetchQueries: [TRIP_QUERY, EXPENSES_QUERY],
    awaitRefetchQueries: true,
  })

  const onDeleteClick = (id: DeleteExpenseMutationVariables['id']) => {
    if (confirm('Are you sure you want to delete expense ' + id + '?')) {
      deleteExpense({ variables: { id } })
    }
  }

  const editable = isOwner && isExpenseEditable(tripStatus)
  const disabledReason = !isOwner
    ? 'Only the trip owner can modify this expense'
    : !editable
      ? tripStatus === 'PENDING'
        ? 'This expense cannot be modified because the trip is pending reimbursement'
        : 'This expense cannot be modified because the trip has been reimbursed'
      : ''

  return (
    <TooltipProvider>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="h-8 w-8 bg-muted p-0">
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {/* Navigate explicitly and close the menu right away, so it doesn't
              linger on screen while the next page is still loading. */}
          <DropdownMenuItem
            onSelect={() => {
              setOpen(false)
              navigate(routes.expense({ id }))
            }}
          >
            Show
          </DropdownMenuItem>

          {editable ? (
            <DropdownMenuItem
              className="text-sky-600"
              onSelect={() => {
                setOpen(false)
                navigate(routes.editExpense({ id }))
              }}
            >
              Edit
            </DropdownMenuItem>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuItem
                  className="cursor-not-allowed text-sky-600 opacity-50"
                  onClick={() =>
                    toast.error(
                      `Cannot edit expenses for trips that are ${tripStatus.toLowerCase()}`
                    )
                  }
                >
                  Edit
                </DropdownMenuItem>
              </TooltipTrigger>
              <TooltipContent>
                <p>{disabledReason}</p>
              </TooltipContent>
            </Tooltip>
          )}

          {editable ? (
            <DropdownMenuItem
              className="text-rose-500"
              onClick={() => onDeleteClick(id)}
            >
              Delete
            </DropdownMenuItem>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuItem
                  className="cursor-not-allowed text-rose-500 opacity-50"
                  onClick={() =>
                    toast.error(
                      `Cannot delete expenses for trips that are ${tripStatus.toLowerCase()}`
                    )
                  }
                >
                  Delete
                </DropdownMenuItem>
              </TooltipTrigger>
              <TooltipContent>
                <p>{disabledReason}</p>
              </TooltipContent>
            </Tooltip>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </TooltipProvider>
  )
}
