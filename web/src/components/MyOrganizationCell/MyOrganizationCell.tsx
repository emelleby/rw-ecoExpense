import { useState } from 'react'

import { useApolloClient } from '@apollo/client'
import type {
  FindMyOrganization,
  FindMyOrganizationVariables,
  UpdateMyOrganizationInput,
} from 'types/graphql'

import { navigate, routes } from '@redwoodjs/router'
import type {
  CellSuccessProps,
  CellFailureProps,
  TypedDocumentNode,
} from '@redwoodjs/web'
import { useMutation } from '@redwoodjs/web'
import { toast } from '@redwoodjs/web/toast'

import { useAuth } from 'src/auth'
import OrganizationForm from 'src/components/Organization/OrganizationForm'
import { Button } from 'src/components/ui/Button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from 'src/components/ui/Card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from 'src/components/ui/Dialog'
import { Input } from 'src/components/ui/Input'
import PageLoading from 'src/components/ui/PageLoading'

export const QUERY: TypedDocumentNode<
  FindMyOrganization,
  FindMyOrganizationVariables
> = gql`
  query FindMyOrganization($id: Int!) {
    organization: organization(id: $id) {
      id
      regnr
      name
      description
      createdAt
      users {
        id
      }
    }
  }
`

const UPDATE_MY_ORGANIZATION = gql`
  mutation UpdateMyOrganizationMutation($input: UpdateMyOrganizationInput!) {
    updateMyOrganization(input: $input) {
      id
      regnr
      name
      description
    }
  }
`

const DEACTIVATE_MY_ORGANIZATION = gql`
  mutation DeactivateMyOrganizationMutation($confirmName: String!) {
    deactivateMyOrganization(confirmName: $confirmName) {
      id
      status
    }
  }
`

export const Loading = PageLoading

export const Empty = () => <div>Organization not found</div>

export const Failure = ({ error }: CellFailureProps) => (
  <div className="rw-cell-error">{error?.message}</div>
)

type Organization = NonNullable<FindMyOrganization['organization']>

const DeleteOrganizationDialog = ({
  organization,
  open,
  onOpenChange,
}: {
  organization: Organization
  open: boolean
  onOpenChange: (open: boolean) => void
}) => {
  const { reauthenticate } = useAuth()
  const client = useApolloClient()
  const [confirmName, setConfirmName] = useState('')
  const [deactivate, { loading }] = useMutation(DEACTIVATE_MY_ORGANIZATION)

  const onConfirm = async () => {
    try {
      await deactivate({ variables: { confirmName } })
      toast.success(`${organization.name} has been deleted`)
      // The organization is gone for everyone in it, this admin included
      await reauthenticate()
      await client.resetStore()
      navigate(routes.onboarding())
    } catch (error) {
      toast.error(error.message)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setConfirmName('')
        onOpenChange(next)
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {organization.name}?</DialogTitle>
          <DialogDescription>
            There is no turning back. Read this before you continue.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p>Everything that belongs to the organization will be removed:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>its {organization.users.length} user(s)</li>
            <li>its projects</li>
            <li>all trips and expenses, receipts included</li>
          </ul>
          <p>
            Users who are also members of another organization keep their
            account; they lose only their membership in {organization.name}.
          </p>
          <p>
            Everyone in {organization.name}, you included, loses access right
            away. The data is removed for good shortly after.
          </p>
          <label htmlFor="confirmName" className="block pt-2 font-medium">
            Type <span className="font-mono">{organization.name}</span> to
            confirm
          </label>
          <Input
            id="confirmName"
            value={confirmName}
            autoComplete="off"
            onChange={(e) => setConfirmName(e.target.value)}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={confirmName.trim() !== organization.name || loading}
            onClick={onConfirm}
          >
            Delete organization
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export const Success = ({
  organization,
}: CellSuccessProps<FindMyOrganization, FindMyOrganizationVariables>) => {
  const [deleting, setDeleting] = useState(false)
  const [update, { loading, error }] = useMutation(UPDATE_MY_ORGANIZATION, {
    onCompleted: () => toast.success('Organization saved'),
    // The switcher shows the name
    refetchQueries: ['MyMembershipsQuery'],
  })

  const onSave = ({ regnr, name, description }: UpdateMyOrganizationInput) =>
    update({ variables: { input: { regnr, name, description } } })

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4">
      <Card>
        <CardHeader>
          <CardTitle>Organization</CardTitle>
          <CardDescription>
            The organization you are working in now. Switch organization in the
            sidebar to manage another.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OrganizationForm
            organization={organization}
            onSave={onSave}
            error={error}
            loading={loading}
          />
        </CardContent>
      </Card>

      <Card className="border-destructive">
        <CardHeader>
          <CardTitle className="text-destructive">
            Delete organization
          </CardTitle>
          <CardDescription>
            Removes {organization.name} with its users, projects, trips and
            expenses. This cannot be undone.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="destructive" onClick={() => setDeleting(true)}>
            Delete organization…
          </Button>
        </CardContent>
      </Card>

      <DeleteOrganizationDialog
        organization={organization}
        open={deleting}
        onOpenChange={setDeleting}
      />
    </div>
  )
}
