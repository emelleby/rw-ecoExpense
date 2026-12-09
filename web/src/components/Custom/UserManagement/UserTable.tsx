import type { FindUsersByOrganization } from 'types/graphql'

import { Link, routes } from '@redwoodjs/router'

import type { useMembershipActions } from 'src/hooks/useMembershipActions'

import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/Table'

export type ManagedUser = FindUsersByOrganization['usersByOrganization'][number]

interface UserTableProps {
  users: ManagedUser[]
  type: 'pending' | 'active' | 'inactive'
  actions: ReturnType<typeof useMembershipActions>
  /** DB id of the signed-in user: an admin cannot change their own membership */
  currentUserId?: number | null
  emptyText?: string
}

export const RoleBadge = ({ role }: { role?: ManagedUser['role'] }) =>
  role ? (
    <Badge variant={role === 'ADMIN' ? 'info' : 'secondary'}>
      {role === 'ADMIN' ? 'Admin' : 'Member'}
    </Badge>
  ) : (
    <span className="text-muted-foreground">-</span>
  )

export function UserTable({
  users,
  type,
  actions,
  currentUserId,
  emptyText,
}: UserTableProps) {
  const showRole = type !== 'pending'
  const disabled = actions.loading

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>First Name</TableHead>
          <TableHead>Last Name</TableHead>
          <TableHead>Email</TableHead>
          {showRole && <TableHead>Role</TableHead>}
          <TableHead className="text-right">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {users.length === 0 && (
          <TableRow>
            <TableCell
              colSpan={showRole ? 5 : 4}
              className="text-center text-muted-foreground"
            >
              {emptyText ?? 'No users.'}
            </TableCell>
          </TableRow>
        )}
        {users.map((user) => {
          const isSelf = user.id === currentUserId
          return (
            <TableRow key={user.id}>
              <TableCell>
                {user.firstName}
                {isSelf && (
                  <span className="ml-1 text-muted-foreground">(you)</span>
                )}
              </TableCell>
              <TableCell>{user.lastName}</TableCell>
              <TableCell>{user.email}</TableCell>
              {showRole && (
                <TableCell>
                  <RoleBadge role={user.role} />
                </TableCell>
              )}
              <TableCell className="text-right">
                <div className="flex justify-end gap-2">
                  {type === 'pending' && (
                    <>
                      <Button
                        variant="default"
                        size="sm"
                        disabled={disabled}
                        onClick={() => actions.approve(user, 'MEMBER')}
                      >
                        Approve
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={disabled}
                        onClick={() => actions.approve(user, 'ADMIN')}
                      >
                        Approve as admin
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={disabled}
                        onClick={() => actions.reject(user)}
                      >
                        Deny
                      </Button>
                    </>
                  )}
                  {type !== 'pending' && (
                    <Button variant="outline" size="sm" asChild>
                      <Link to={routes.user({ id: user.id })}>Details</Link>
                    </Button>
                  )}
                  {type === 'active' && !isSelf && (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={disabled}
                        onClick={() =>
                          actions.setRole(
                            user,
                            user.role === 'ADMIN' ? 'MEMBER' : 'ADMIN'
                          )
                        }
                      >
                        {user.role === 'ADMIN' ? 'Make member' : 'Make admin'}
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={disabled}
                        onClick={() => actions.deactivate(user)}
                      >
                        Deactivate
                      </Button>
                    </>
                  )}
                  {type === 'inactive' && (
                    <Button
                      variant="default"
                      size="sm"
                      disabled={disabled}
                      onClick={() => actions.reactivate(user)}
                    >
                      Reactivate
                    </Button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
