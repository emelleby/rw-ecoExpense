import { useState } from 'react'

import type { useMembershipActions } from 'src/hooks/useMembershipActions'

import { UserSearch } from './UserSearch'
import { type ManagedUser, UserTable } from './UserTable'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'

interface UserManagementProps {
  pendingUsers: ManagedUser[]
  activeUsers: ManagedUser[]
  inactiveUsers: ManagedUser[]
  currentUserId?: number | null
  actions: ReturnType<typeof useMembershipActions>
}

export function UserManagement({
  pendingUsers,
  activeUsers,
  inactiveUsers,
  currentUserId,
  actions,
}: UserManagementProps) {
  const [searchQuery, setSearchQuery] = useState('')

  const searchTerm = searchQuery.trim().toLowerCase()
  const filteredActiveUsers = searchTerm
    ? activeUsers.filter((user) =>
        [user.firstName, user.lastName, user.email].some((value) =>
          value?.toLowerCase().includes(searchTerm)
        )
      )
    : activeUsers

  return (
    <div className="space-y-8">
      <Card>
        <CardHeader>
          <CardTitle>Pending join requests</CardTitle>
        </CardHeader>
        <CardContent>
          <UserTable
            users={pendingUsers}
            type="pending"
            actions={actions}
            currentUserId={currentUserId}
            emptyText="No pending join requests."
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Active members</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <UserSearch value={searchQuery} onChange={setSearchQuery} />
          <UserTable
            users={filteredActiveUsers}
            type="active"
            actions={actions}
            currentUserId={currentUserId}
            emptyText={
              searchTerm ? 'No members match the search.' : 'No active members.'
            }
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Deactivated members</CardTitle>
        </CardHeader>
        <CardContent>
          <UserTable
            users={inactiveUsers}
            type="inactive"
            actions={actions}
            currentUserId={currentUserId}
            emptyText="No deactivated members."
          />
        </CardContent>
      </Card>
    </div>
  )
}
