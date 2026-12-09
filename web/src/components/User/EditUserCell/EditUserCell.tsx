import type { EditUserById, EditUserByIdVariables } from 'types/graphql'

import { navigate, routes } from '@redwoodjs/router'
import type {
  CellSuccessProps,
  CellFailureProps,
  TypedDocumentNode,
} from '@redwoodjs/web'

import { useAuth } from 'src/auth'
import PageLoading from 'src/components/ui/PageLoading'
import UserForm from 'src/components/User/UserForm'
import {
  type MemberRole,
  useMembershipActions,
} from 'src/hooks/useMembershipActions'

export const QUERY: TypedDocumentNode<EditUserById, EditUserByIdVariables> =
  gql`
    query EditUserById($id: Int!) {
      user: user(id: $id) {
        id
        clerkId
        username
        email
        firstName
        lastName
        status
        role
        organizationId
      }
    }
  `

export const Loading = PageLoading

export const Failure = ({ error }: CellFailureProps) => (
  <div className="rw-cell-error">{error?.message}</div>
)

export const Success = ({ user }: CellSuccessProps<EditUserById>) => {
  const { currentUser } = useAuth()
  const { setRole, loading } = useMembershipActions({
    refetchQueries: [{ query: QUERY, variables: { id: user.id } }],
  })

  const onSave = async (role: MemberRole) => {
    if (role === user.role) {
      navigate(routes.user({ id: user.id }))
      return
    }
    if (await setRole(user, role)) {
      navigate(routes.user({ id: user.id }))
    }
  }

  let disabledReason: string | undefined
  if (user.id === currentUser?.dbUserId) {
    disabledReason = 'You cannot change your own role.'
  } else if (user.status !== 'ACTIVE') {
    disabledReason = 'Only active members can have their role changed.'
  }

  return (
    <div className="rw-segment">
      <header className="rw-segment-header">
        <h2 className="rw-heading rw-heading-secondary">
          Change role for user {user.id}
        </h2>
      </header>
      <div className="rw-segment-main">
        <UserForm
          user={user}
          onSave={onSave}
          loading={loading}
          disabledReason={disabledReason}
        />
      </div>
    </div>
  )
}
