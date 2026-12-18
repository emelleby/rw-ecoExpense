import { useUser, UserButton } from '@clerk/clerk-react'
import type { MyMembershipsQuery } from 'types/graphql'

import { Redirect, routes } from '@cedarjs/router'
import { Metadata, useMutation, useQuery } from '@cedarjs/web'
import { toast } from '@cedarjs/web/toast'

import { useAuth } from 'src/auth'
import OnboardingCell from 'src/components/OnboardingCell'
import { MY_MEMBERSHIPS } from 'src/components/OrganizationSwitcher/OrganizationSwitcher'
import { Button } from 'src/components/ui/Button'

const UserRole = () => {
  const { user } = useUser()
  const { currentUser } = useAuth()

  return (
    <div className="text-foreground">
      <h1 className="text-2xl">Welcome, {user.firstName ?? user.username}</h1>
      <p>Your role: {currentUser.roles?.join(', ') || 'No role assigned'}</p>
    </div>
  )
}

const CANCEL_JOIN_REQUEST = gql`
  mutation CancelJoinRequest($organizationId: Int!) {
    cancelJoinRequest(organizationId: $organizationId)
  }
`

const OnboardingPage = () => {
  const { isAuthenticated, hasRole, reauthenticate } = useAuth()
  const { data, loading } = useQuery<MyMembershipsQuery>(MY_MEMBERSHIPS, {
    skip: !isAuthenticated,
  })
  const [cancelJoinRequest, { loading: cancelling }] = useMutation(
    CANCEL_JOIN_REQUEST,
    { refetchQueries: ['MyMembershipsQuery'], awaitRefetchQueries: true }
  )

  if (!isAuthenticated) {
    return <Redirect to={routes.login()} />
  }
  if (hasRole(['admin', 'member', 'superuser'])) {
    return <Redirect to={routes.homey()} />
  }

  // ponytail: shows one waiting request or inactive membership; M2 lists them all in the switcher
  const all = data?.myMemberships ?? []
  // A deactivated organization is gone for good: say so, and let them start over
  const closed = all.filter((m) => m.organization?.status === 'INACTIVE')
  const memberships = all.filter((m) => m.organization?.status !== 'INACTIVE')
  const membership =
    memberships.find((m) => m.status === 'PENDING') ?? memberships[0]

  const onCancel = async () => {
    try {
      await cancelJoinRequest({
        variables: { organizationId: membership.organization.id },
      })
      await reauthenticate()
    } catch (error) {
      toast.error(error.message)
    }
  }

  return (
    <>
      <Metadata title="Onboarding" description="Onboarding page" />
      <div className="flex min-h-screen flex-col items-center">
        <UserButton />
        <h1 className="mt-6 text-2xl font-bold">Complete Your Profile</h1>

        <div className="mt-8 w-full max-w-md rounded-lg p-6">
          <UserRole />
          {!loading && closed.length > 0 && (
            <p className="mt-4">
              {closed.map((m) => m.organization.name).join(', ')}{' '}
              {closed.length === 1 ? 'has' : 'have'} been deactivated by an
              admin. You can create a new organization or ask to join another.
            </p>
          )}
          {loading ? null : membership?.status === 'PENDING' ? (
            <div className="mt-4">
              <p>
                Your request to join {membership.organization?.name} is waiting
                for an admin.
              </p>
              <Button
                variant="outline"
                className="mt-4"
                onClick={onCancel}
                disabled={cancelling}
              >
                Cancel request
              </Button>
            </div>
          ) : membership ? (
            <p className="mt-4">
              Your membership is not active. Contact an admin of{' '}
              {membership.organization?.name}.
            </p>
          ) : (
            <OnboardingCell />
          )}
        </div>
      </div>

      {/*
          My default route is named `onboarding`, link to me with:
          `<Link to={routes.onboarding()}>Onboarding</Link>`
      */}
    </>
  )
}

export default OnboardingPage
