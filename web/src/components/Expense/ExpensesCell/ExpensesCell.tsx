import type { FindExpenses, FindExpensesVariables } from 'types/graphql'

import { Link, routes } from '@cedarjs/router'
import type {
  CellSuccessProps,
  CellFailureProps,
  TypedDocumentNode,
} from '@cedarjs/web'

import Expenses from 'src/components/Expense/Expenses'
import PageLoading from 'src/components/ui/PageLoading'

export const QUERY: TypedDocumentNode<FindExpenses, FindExpensesVariables> =
  gql`
    query FindExpenses {
      expenses {
        id
        categoryId
        amount
        currency
        exchangeRate
        nokAmount
        date
        description
        merchant
        kilometers
        fuelType
        fuelAmountLiters
        sectorId
        tripId
        trip {
          id
          name
          reimbursementStatus
        }
        projectId
        userId
        scope1Co2Emissions
        scope2Co2Emissions
        scope3Co2Emissions
        totalCo2Emissions
        kwh
        scope3CategoryId
        receipt {
          id
          url
        }
        category {
          id
          name
        }
      }
    }
  `

export const Loading = PageLoading

export const Empty = () => {
  return (
    <div className="rw-text-center">
      No expenses yet.{' '}
      <Link to={routes.newExpense()} className="rw-link">
        Create one?
      </Link>
    </div>
  )
}

export const Failure = ({ error }: CellFailureProps<FindExpenses>) => (
  <div className="rw-cell-error">Failure: {error?.message}</div>
)

export const Success = ({
  expenses,
}: CellSuccessProps<FindExpenses, FindExpensesVariables>) => {
  return <Expenses expenses={expenses} />
}
