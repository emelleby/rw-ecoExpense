import type { FindProjectById, FindProjectByIdVariables } from 'types/graphql'

import type {
  CellSuccessProps,
  CellFailureProps,
  TypedDocumentNode,
} from '@cedarjs/web'

import Project from 'src/components/Project/Project'
import PageLoading from 'src/components/ui/PageLoading'

// The API decides which trips come back: all of them for an admin, only the
// caller's own for a member (readableByMe in api/src/lib/authz.ts).
export const QUERY: TypedDocumentNode<
  FindProjectById,
  FindProjectByIdVariables
> = gql`
  query FindProjectById($id: Int!) {
    project: project(id: $id) {
      id
      name
      description
      active
      organizationId
      createdBy {
        id
        email
        username
        firstName
        lastName
      }
      createdAt
      trips {
        id
        name
        startDate
        endDate
        reimbursementStatus
        user {
          id
          email
          firstName
          lastName
        }
        expenses {
          id
          nokAmount
          totalCo2Emissions
          category {
            id
            name
          }
        }
      }
    }
  }
`

export const Loading = PageLoading

export const Empty = () => <div>Project not found</div>

export const Failure = ({
  error,
}: CellFailureProps<FindProjectByIdVariables>) => (
  <div className="rw-cell-error">{error?.message}</div>
)

export const Success = ({
  project,
}: CellSuccessProps<FindProjectById, FindProjectByIdVariables>) => {
  // key: start with a cleared member filter when moving to another project
  return <Project key={project.id} project={project} />
}
