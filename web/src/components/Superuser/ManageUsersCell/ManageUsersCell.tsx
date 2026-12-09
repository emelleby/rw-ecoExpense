import { useState } from 'react'

import type {
  FindManagedUsers,
  FindManagedUsersVariables,
  ManageUserInput,
} from 'types/graphql'

import {
  Form,
  Label,
  TextField,
  SelectField,
  FieldError,
  Submit,
} from '@redwoodjs/forms'
import { Link, routes } from '@redwoodjs/router'
import type {
  CellSuccessProps,
  CellFailureProps,
  TypedDocumentNode,
} from '@redwoodjs/web'
import { useMutation } from '@redwoodjs/web'
import { toast } from '@redwoodjs/web/toast'

import PageLoading from 'src/components/ui/PageLoading'

import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/Table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/Tabs'

export const QUERY: TypedDocumentNode<
  FindManagedUsers,
  FindManagedUsersVariables
> = gql`
  query FindManagedUsers {
    managedUsers {
      id
      clerkId
      username
      email
      firstName
      lastName
      role
      isSuperuser
      status
      organizationId
      organizationName
      tripCount
      expenseCount
    }
    managedOrganizations {
      id
      regnr
      name
      createdAt
      status
      deactivatedAt
      userCount
      projectCount
      tripCount
      expenseCount
    }
  }
`

const MANAGE_USER_MUTATION = gql`
  mutation ManageUserMutation($id: Int!, $input: ManageUserInput!) {
    manageUser(id: $id, input: $input) {
      id
    }
  }
`

const PURGE_USER_MUTATION = gql`
  mutation PurgeUserMutation($id: Int!) {
    purgeUser(id: $id) {
      users
      projects
      trips
      expenses
    }
  }
`

const REACTIVATE_ORGANIZATION_MUTATION = gql`
  mutation ReactivateOrganizationMutation($id: Int!) {
    updateOrganization(id: $id, input: { status: ACTIVE }) {
      id
    }
  }
`

const PURGE_ORGANIZATION_MUTATION = gql`
  mutation PurgeOrganizationMutation($id: Int!) {
    purgeOrganization(id: $id) {
      users
      projects
      trips
      expenses
    }
  }
`

type ManagedUser = FindManagedUsers['managedUsers'][number]
type ManagedOrganization = FindManagedUsers['managedOrganizations'][number]
type PurgeResult = {
  users: number
  projects: number
  trips: number
  expenses: number
}

const summarize = (r: PurgeResult) =>
  [
    r.users && `${r.users} user(s)`,
    r.projects && `${r.projects} project(s)`,
    `${r.trips} trip(s)`,
    `${r.expenses} expense(s)`,
  ]
    .filter(Boolean)
    .join(', ')

const mutationOptions = (onDone?: () => void) => ({
  onError: (error) => toast.error(error.message),
  refetchQueries: [{ query: QUERY }],
  awaitRefetchQueries: true,
  onCompleted: onDone,
})

const statusVariant = (status: string) =>
  status === 'ACTIVE'
    ? 'default'
    : status === 'PENDING'
      ? 'secondary'
      : 'outline'

export const Loading = PageLoading

export const Failure = ({ error }: CellFailureProps) => (
  <div className="rw-cell-error">{error?.message}</div>
)

type EditUserDialogProps = {
  user: ManagedUser | null
  organizations: ManagedOrganization[]
  onClose: () => void
}

const EditUserDialog = ({
  user,
  organizations,
  onClose,
}: EditUserDialogProps) => {
  const [manageUser, { loading }] = useMutation(
    MANAGE_USER_MUTATION,
    mutationOptions(() => {
      toast.success('User updated')
      onClose()
    })
  )

  const onSubmit = (data: Record<string, string>) => {
    const input: ManageUserInput = {
      username: data.username,
      email: data.email,
      firstName: data.firstName || null,
      lastName: data.lastName || null,
      role: (data.role || null) as ManageUserInput['role'],
      status: data.status as ManageUserInput['status'],
      organizationId: Number(data.organizationId),
    }
    manageUser({ variables: { id: user.id, input } })
  }

  const text = (name: string, label: string, required = false) => (
    <div className="space-y-1">
      <Label name={name} className="rw-label">
        {label}
      </Label>
      <TextField
        name={name}
        className="rw-input"
        errorClassName="rw-input rw-input-error"
        defaultValue={user?.[name] ?? ''}
        validation={{ required }}
      />
      <FieldError name={name} className="rw-field-error" />
    </div>
  )

  return (
    <Dialog open={!!user} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit {user?.username}</DialogTitle>
          <DialogDescription>
            Changes are written straight to the database.
          </DialogDescription>
        </DialogHeader>
        {user && (
          <Form onSubmit={onSubmit} className="space-y-3">
            {text('username', 'Username', true)}
            {text('email', 'Email', true)}
            <div className="grid grid-cols-2 gap-3">
              {text('firstName', 'First name')}
              {text('lastName', 'Last name')}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label name="role" className="rw-label">
                  Role
                </Label>
                <SelectField
                  name="role"
                  className="rw-input"
                  defaultValue={user.role ?? ''}
                >
                  <option value="">None</option>
                  <option value="MEMBER">Member</option>
                  <option value="ADMIN">Admin</option>
                </SelectField>
              </div>
              <div className="space-y-1">
                <Label name="status" className="rw-label">
                  Status
                </Label>
                <SelectField
                  name="status"
                  className="rw-input"
                  defaultValue={user.status}
                >
                  <option value="PENDING">Pending</option>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </SelectField>
              </div>
            </div>
            <div className="space-y-1">
              <Label name="organizationId" className="rw-label">
                Organization
              </Label>
              <SelectField
                name="organizationId"
                className="rw-input"
                defaultValue={String(user.organizationId)}
              >
                {organizations.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </SelectField>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={loading}
              >
                Cancel
              </Button>
              <Submit disabled={loading} className="rw-button rw-button-blue">
                {loading ? 'Saving...' : 'Save'}
              </Submit>
            </DialogFooter>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  )
}

export const Success = ({
  managedUsers,
  managedOrganizations,
}: CellSuccessProps<FindManagedUsers, FindManagedUsersVariables>) => {
  const [editing, setEditing] = useState<ManagedUser | null>(null)

  const [purgeUser] = useMutation(PURGE_USER_MUTATION, {
    ...mutationOptions(),
    onCompleted: ({ purgeUser }) =>
      toast.success(`Deleted ${summarize(purgeUser)}`),
  })
  const [purgeOrganization] = useMutation(PURGE_ORGANIZATION_MUTATION, {
    ...mutationOptions(),
    onCompleted: ({ purgeOrganization }) =>
      toast.success(`Deleted ${summarize(purgeOrganization)}`),
  })
  const [reactivateOrganization] = useMutation(
    REACTIVATE_ORGANIZATION_MUTATION,
    {
      ...mutationOptions(),
      onCompleted: () => toast.success('Organization reactivated'),
    }
  )
  const inactiveCount = managedOrganizations.filter(
    (o) => o.status === 'INACTIVE'
  ).length

  const onDeleteUser = (u: ManagedUser) => {
    if (
      confirm(
        `Delete ${u.email} with ${u.tripCount} trip(s) and ${u.expenseCount} expense(s)?\n\n` +
          'Their receipts and time tracking are deleted too. This cannot be undone.'
      )
    ) {
      purgeUser({ variables: { id: u.id } })
    }
  }

  const onDeleteOrganization = (o: ManagedOrganization) => {
    if (
      confirm(
        `Delete ${o.name} with ${o.userCount} user(s), ${o.projectCount} project(s), ` +
          `${o.tripCount} trip(s) and ${o.expenseCount} expense(s)?\n\nThis cannot be undone.`
      )
    ) {
      purgeOrganization({ variables: { id: o.id } })
    }
  }

  return (
    <div className="space-y-4 p-4">
      <Tabs defaultValue="users">
        <TabsList>
          <TabsTrigger value="users">Users ({managedUsers.length})</TabsTrigger>
          <TabsTrigger value="organizations">
            Organizations ({managedOrganizations.length}
            {inactiveCount > 0 && `, ${inactiveCount} inactive`})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="users">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Organization</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Trips</TableHead>
                <TableHead className="text-right">Expenses</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {managedUsers.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <div className="font-medium">
                      {[u.firstName, u.lastName].filter(Boolean).join(' ') ||
                        u.username}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {u.email}
                    </div>
                  </TableCell>
                  <TableCell>{u.organizationName}</TableCell>
                  <TableCell>
                    {u.role?.toLowerCase() ?? '—'}
                    {u.isSuperuser && (
                      <Badge variant="outline" className="ml-2">
                        superuser
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusVariant(u.status)}>
                      {u.status.toLowerCase()}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">{u.tripCount}</TableCell>
                  <TableCell className="text-right">{u.expenseCount}</TableCell>
                  <TableCell className="space-x-2 text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEditing(u)}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => onDeleteUser(u)}
                    >
                      Delete
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="organizations">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Organization</TableHead>
                <TableHead>Regnr</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Users</TableHead>
                <TableHead className="text-right">Projects</TableHead>
                <TableHead className="text-right">Trips</TableHead>
                <TableHead className="text-right">Expenses</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {managedOrganizations.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="font-medium">{o.name}</TableCell>
                  <TableCell>{o.regnr}</TableCell>
                  <TableCell>
                    {o.status === 'INACTIVE' ? (
                      <>
                        <Badge variant="destructive">inactive</Badge>
                        <div className="mt-1 text-xs text-muted-foreground">
                          Deactivated by its admin
                          {o.deactivatedAt &&
                            ` on ${new Date(o.deactivatedAt).toLocaleDateString()}`}
                          ; waiting to be deleted
                        </div>
                      </>
                    ) : (
                      <Badge variant="default">active</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">{o.userCount}</TableCell>
                  <TableCell className="text-right">{o.projectCount}</TableCell>
                  <TableCell className="text-right">{o.tripCount}</TableCell>
                  <TableCell className="text-right">{o.expenseCount}</TableCell>
                  <TableCell className="space-x-2 text-right">
                    {o.status === 'INACTIVE' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          reactivateOrganization({ variables: { id: o.id } })
                        }
                      >
                        Reactivate
                      </Button>
                    )}
                    <Button size="sm" variant="outline" asChild>
                      <Link to={routes.editOrganization({ id: o.id })}>
                        Edit
                      </Link>
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => onDeleteOrganization(o)}
                    >
                      Delete
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>
      </Tabs>

      <EditUserDialog
        user={editing}
        organizations={managedOrganizations}
        onClose={() => setEditing(null)}
      />
    </div>
  )
}
