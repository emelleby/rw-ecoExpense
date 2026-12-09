// Used by onboarding (creates the organization with you as its admin) and by the
// superuser page /admin/organizations/new (creates the organization only).
import { useApolloClient } from '@apollo/client'
import type { CreateOrganizationInput } from 'types/graphql'

import { navigate, routes } from '@redwoodjs/router'
import { useMutation } from '@redwoodjs/web'
import { toast } from '@redwoodjs/web/toast'

import { useAuth } from 'src/auth'
import OrganizationForm from 'src/components/Organization/OrganizationForm'

const CREATE_ORGANIZATION_MUTATION = gql`
  mutation CreateOrganizationMutation($input: CreateOrganizationInput!) {
    createOrganization(input: $input) {
      id
    }
  }
`
const CREATE_MY_ORGANIZATION_MUTATION = gql`
  mutation CreateMyOrganizationMutation($input: CreateOrganizationInput!) {
    createMyOrganization(input: $input) {
      id
    }
  }
`

const NewOrganization = ({ onboarding = false }: { onboarding?: boolean }) => {
  const { reauthenticate } = useAuth()
  const client = useApolloClient()

  const [create, { loading, error }] = useMutation(
    onboarding ? CREATE_MY_ORGANIZATION_MUTATION : CREATE_ORGANIZATION_MUTATION,
    {
      onCompleted: async () => {
        toast.success('Organization created')
        if (onboarding) {
          // Picks up the new admin role from the database
          await reauthenticate()
          // The new organization is now active: drop the old one's data
          await client.resetStore()
          navigate(routes.homey())
        } else {
          navigate(routes.organizations())
        }
      },
      onError: (error) => {
        toast.error(error.message)
      },
    }
  )

  const onSave = (input: CreateOrganizationInput) => {
    create({ variables: { input } })
  }

  return (
    <div className="mt-6">
      <header className="">
        <h2 className="mb-8 text-xl font-bold">New Organization</h2>
      </header>
      <div className="">
        <OrganizationForm onSave={onSave} loading={loading} error={error} />
      </div>
    </div>
  )
}

export default NewOrganization
