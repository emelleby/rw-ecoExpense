import type {
  FindSharedTripByToken,
  FindSharedTripByTokenVariables,
} from 'types/graphql'

import type {
  CellSuccessProps,
  CellFailureProps,
  TypedDocumentNode,
} from '@redwoodjs/web'


import TripReport from '../TripReport/TripReport'
import PageLoading from 'src/components/ui/PageLoading'

export const QUERY: TypedDocumentNode<
  FindSharedTripByToken,
  FindSharedTripByTokenVariables
> = gql`
  query FindSharedTripByToken($token: String!) {
    trip: sharedTripReport(token: $token) {
      name
      description
      startDate
      endDate
      approvedDate
      reimbursementStatus
      transactionId
      secondaryCurrency
      projectName
      owner {
        firstName
        lastName
        email
        homeAddress
        workAddress
        bankAccount
        iban
        swiftBic
        internationalAccountName
        internationalBankAddress
      }
      expenses {
        date
        description
        merchant
        categoryName
        nokAmount
        secondaryAmount
        kwh
        scope1Co2Emissions
        scope2Co2Emissions
        scope3Co2Emissions
        totalCo2Emissions
        receiptUrl
      }
    }
  }
`

export const Loading = PageLoading

export const Empty = () => <div>Trip not found</div>

export const Failure = ({
  error,
}: CellFailureProps<FindSharedTripByTokenVariables>) => (
  <div className="rw-cell-error">{error?.message}</div>
)

export const Success = ({
  trip,
}: CellSuccessProps<FindSharedTripByToken, FindSharedTripByTokenVariables>) => {
  // The shared report has no ids or relations; shape it the way TripReport reads a trip.
  return (
    <TripReport
      trip={{
        ...trip,
        id: 0,
        project: trip.projectName ? { id: 0, name: trip.projectName } : null,
        user: { id: 0, ...trip.owner, email: trip.owner.email ?? '' },
        expenses: trip.expenses.map((e, i) => ({
          ...e,
          id: i,
          categoryId: 0,
          kwh: e.kwh ?? 0,
          category: { name: e.categoryName ?? '' },
          receipt: e.receiptUrl ? { url: e.receiptUrl } : null,
        })),
      }}
    />
  )
}
