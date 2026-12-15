import { AlertCircle } from 'lucide-react'
import type { FindProjects, FindProjectsVariables } from 'types/graphql'

import { Link, routes } from '@cedarjs/router'
import type {
  CellSuccessProps,
  CellFailureProps,
  TypedDocumentNode,
} from '@cedarjs/web'

import Projects from 'src/components/Project/Projects'
import PageLoading from 'src/components/ui/PageLoading'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/Alert'

export const QUERY: TypedDocumentNode<FindProjects, FindProjectsVariables> =
  gql`
    query FindProjects {
      projects {
        id
        name
        description
        active
        organizationId
        expenses {
          id
          nokAmount
        }

        trips {
          id
        }

        createdBy {
          id
          username
        }
        createdAt
      }
    }
  `

export const Loading = PageLoading

export const Empty = () => {
  return (
    <Alert variant="warning">
      <AlertCircle className="h-5 w-5" />
      <AlertTitle>No Projects Found</AlertTitle>
      <AlertDescription>
        <p>Your organization needs at least one project to track expenses.</p>
        <Link
          to={routes.newProject()}
          className="mt-2 inline-block font-medium text-warning hover:text-warning/80"
        >
          Create First Project →
        </Link>
      </AlertDescription>
    </Alert>
  )
}

export const Failure = ({ error }: CellFailureProps<FindProjects>) => (
  <div className="rw-cell-error">{error?.message}</div>
)

export const Success = ({
  projects,
}: CellSuccessProps<FindProjects, FindProjectsVariables>) => {
  return <Projects projects={projects} />
}
