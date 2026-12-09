import type { FindUsersByOrganization } from 'types/graphql'

import { useAuth } from 'src/auth'
import { UserManagement } from 'src/components/Custom/UserManagement/UserManagement'
import { QUERY } from 'src/components/User/UsersCell'
import { useMembershipActions } from 'src/hooks/useMembershipActions'

const UsersList = ({
  usersByOrganization: users,
  organization,
}: FindUsersByOrganization) => {
  const { hasRole, currentUser } = useAuth()

  const actions = useMembershipActions({
    refetchQueries: [
      { query: QUERY, variables: { organizationId: organization.id } },
    ],
  })

  const pendingUsers = users.filter((user) => user.status === 'PENDING')
  const activeUsers = users.filter((user) => user.status === 'ACTIVE')
  const inactiveUsers = users.filter((user) => user.status === 'INACTIVE')

  return (
    <div>
      <div className="mb-6 space-y-2 border-b pb-4">
        <h1 className="text-2xl font-semibold tracking-tight">
          {organization.name}
        </h1>
        <p className="text-sm text-muted-foreground">
          Organization number: {organization.regnr}
        </p>
        {hasRole('superuser') && (
          <p className="text-sm text-muted-foreground">
            Organization Id: {organization.id}
          </p>
        )}
      </div>

      <UserManagement
        pendingUsers={pendingUsers}
        activeUsers={activeUsers}
        inactiveUsers={inactiveUsers}
        currentUserId={currentUser?.dbUserId as number | null | undefined}
        actions={actions}
      />
    </div>
  )
}

export default UsersList
