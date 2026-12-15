import type { useMutation as useApolloMutation } from '@apollo/client/react'
import type {
  ApproveJoinRequestMutation,
  ApproveJoinRequestMutationVariables,
  DeactivateMemberMutation,
  DeactivateMemberMutationVariables,
  ReactivateMemberMutation,
  ReactivateMemberMutationVariables,
  RejectJoinRequestMutation,
  RejectJoinRequestMutationVariables,
  SetMemberRoleMutation,
  SetMemberRoleMutationVariables,
} from 'types/graphql'

import { useMutation } from '@cedarjs/web'
import type { TypedDocumentNode } from '@cedarjs/web'
import { toast } from '@cedarjs/web/toast'

// Membership mutations act in the caller's active organization when
// organizationId is omitted, which is what the web always does.

const APPROVE_JOIN_REQUEST: TypedDocumentNode<
  ApproveJoinRequestMutation,
  ApproveJoinRequestMutationVariables
> = gql`
  mutation ApproveJoinRequestMutation($userId: Int!, $role: USER_ROLE!) {
    approveJoinRequest(userId: $userId, role: $role) {
      id
      status
      role
    }
  }
`

const REJECT_JOIN_REQUEST: TypedDocumentNode<
  RejectJoinRequestMutation,
  RejectJoinRequestMutationVariables
> = gql`
  mutation RejectJoinRequestMutation($userId: Int!) {
    rejectJoinRequest(userId: $userId) {
      id
    }
  }
`

const SET_MEMBER_ROLE: TypedDocumentNode<
  SetMemberRoleMutation,
  SetMemberRoleMutationVariables
> = gql`
  mutation SetMemberRoleMutation($userId: Int!, $role: USER_ROLE!) {
    setMemberRole(userId: $userId, role: $role) {
      id
      status
      role
    }
  }
`

const DEACTIVATE_MEMBER: TypedDocumentNode<
  DeactivateMemberMutation,
  DeactivateMemberMutationVariables
> = gql`
  mutation DeactivateMemberMutation($userId: Int!) {
    deactivateMember(userId: $userId) {
      id
      status
      role
    }
  }
`

const REACTIVATE_MEMBER: TypedDocumentNode<
  ReactivateMemberMutation,
  ReactivateMemberMutationVariables
> = gql`
  mutation ReactivateMemberMutation($userId: Int!) {
    reactivateMember(userId: $userId) {
      id
      status
      role
    }
  }
`

export type MemberRole = SetMemberRoleMutationVariables['role']

export interface MemberLike {
  id: number
  firstName?: string | null
  lastName?: string | null
  email: string
}

export const memberName = (user: MemberLike) =>
  [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email

type RefetchQueries = useApolloMutation.Options<
  unknown,
  never
>['refetchQueries']

/**
 * Approve/reject join requests and manage members (role, deactivate,
 * reactivate). Each action asks for confirmation where it is destructive,
 * shows a toast and refetches `refetchQueries`. Resolves to true on success.
 */
export const useMembershipActions = ({
  refetchQueries,
}: {
  refetchQueries?: RefetchQueries
}) => {
  const options = { refetchQueries, awaitRefetchQueries: true }
  const [approveJoinRequest, approveState] = useMutation(
    APPROVE_JOIN_REQUEST,
    options
  )
  const [rejectJoinRequest, rejectState] = useMutation(
    REJECT_JOIN_REQUEST,
    options
  )
  const [setMemberRole, roleState] = useMutation(SET_MEMBER_ROLE, options)
  const [deactivateMember, deactivateState] = useMutation(
    DEACTIVATE_MEMBER,
    options
  )
  const [reactivateMember, reactivateState] = useMutation(
    REACTIVATE_MEMBER,
    options
  )

  const run = async (action: () => Promise<unknown>, success: string) => {
    try {
      await action()
      toast.success(success)
      return true
    } catch (error) {
      toast.error((error as Error).message)
      return false
    }
  }

  const approve = (user: MemberLike, role: MemberRole) =>
    run(
      () => approveJoinRequest({ variables: { userId: user.id, role } }),
      `${memberName(user)} approved as ${role === 'ADMIN' ? 'admin' : 'member'}`
    )

  const reject = async (user: MemberLike) => {
    if (!confirm(`Deny the join request from ${memberName(user)}?`)) {
      return false
    }
    return run(
      () => rejectJoinRequest({ variables: { userId: user.id } }),
      `Join request from ${memberName(user)} denied`
    )
  }

  const setRole = async (user: MemberLike, role: MemberRole) => {
    if (
      role === 'MEMBER' &&
      !confirm(`Remove admin rights from ${memberName(user)}?`)
    ) {
      return false
    }
    return run(
      () => setMemberRole({ variables: { userId: user.id, role } }),
      `${memberName(user)} is now ${role === 'ADMIN' ? 'an admin' : 'a member'}`
    )
  }

  const deactivate = async (user: MemberLike) => {
    if (
      !confirm(
        `Deactivate ${memberName(user)}? They will lose access to this organization.`
      )
    ) {
      return false
    }
    return run(
      () => deactivateMember({ variables: { userId: user.id } }),
      `${memberName(user)} deactivated`
    )
  }

  const reactivate = (user: MemberLike) =>
    run(
      () => reactivateMember({ variables: { userId: user.id } }),
      `${memberName(user)} reactivated`
    )

  const loading =
    approveState.loading ||
    rejectState.loading ||
    roleState.loading ||
    deactivateState.loading ||
    reactivateState.loading

  return { approve, reject, setRole, deactivate, reactivate, loading }
}
