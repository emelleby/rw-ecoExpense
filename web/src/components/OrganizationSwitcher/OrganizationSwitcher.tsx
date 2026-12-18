import { useApolloClient } from '@apollo/client/react'
import { Building2, Check, ChevronsUpDown, Plus, Search, X } from 'lucide-react'
import type { MyMembershipsQuery } from 'types/graphql'

import { navigate, routes } from '@cedarjs/router'
import { useMutation, useQuery } from '@cedarjs/web'
import { toast } from '@cedarjs/web/toast'

import { useAuth } from 'src/auth'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'src/components/ui/DropdownMenu'
import { SidebarMenuButton, useSidebar } from 'src/components/ui/Sidebar'

export const MY_MEMBERSHIPS = gql`
  query MyMembershipsQuery {
    myMemberships {
      status
      role
      organization {
        id
        name
        status
      }
    }
  }
`
const SWITCH_ORGANIZATION = gql`
  mutation SwitchOrganization($organizationId: Int!) {
    switchOrganization(organizationId: $organizationId) {
      status
    }
  }
`
const CANCEL_JOIN_REQUEST = gql`
  mutation CancelJoinRequest($organizationId: Int!) {
    cancelJoinRequest(organizationId: $organizationId)
  }
`

const OrganizationSwitcher = () => {
  const { currentUser, reauthenticate } = useAuth()
  const { isMobile } = useSidebar()
  const client = useApolloClient()
  const { data } = useQuery<MyMembershipsQuery>(MY_MEMBERSHIPS)
  const [switchOrganization] = useMutation(SWITCH_ORGANIZATION)
  const [cancelJoinRequest] = useMutation(CANCEL_JOIN_REQUEST, {
    refetchQueries: ['MyMembershipsQuery'],
  })

  const memberships = data?.myMemberships ?? []
  const active = memberships.filter((m) => m.status === 'ACTIVE')
  const waiting = memberships.filter((m) => m.status === 'PENDING')
  const current = active.find(
    (m) => m.organization.id === currentUser?.organizationId
  )

  const onSwitch = async (organizationId: number) => {
    if (organizationId === currentUser?.organizationId) return
    try {
      await switchOrganization({ variables: { organizationId } })
      await reauthenticate()
      // Nothing from the old organization may stay in the cache
      await client.resetStore()
      navigate(routes.homey())
    } catch (error) {
      toast.error(error.message)
    }
  }

  const onCancel = async (organizationId: number) => {
    try {
      await cancelJoinRequest({ variables: { organizationId } })
    } catch (error) {
      toast.error(error.message)
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton
          size="lg"
          tooltip={current?.organization.name ?? 'Organization'}
          className="border border-sidebar-border bg-background shadow-sm hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:shadow-none"
        >
          <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Building2 className="size-4" />
          </div>
          <div className="grid flex-1 text-left text-sm leading-tight">
            <span className="truncate font-semibold">
              {current?.organization.name ?? 'Select organization'}
            </span>
            <span className="truncate text-xs capitalize text-muted-foreground">
              {current
                ? (current.role?.toLowerCase() ?? 'Member')
                : 'No active organization'}
            </span>
          </div>
          <ChevronsUpDown className="ml-auto size-4 opacity-60" />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        side={isMobile ? 'bottom' : 'right'}
        sideOffset={4}
        className="w-[--radix-dropdown-menu-trigger-width] min-w-56 rounded-lg"
      >
        <DropdownMenuLabel className="text-xs text-muted-foreground">
          Organizations
        </DropdownMenuLabel>
        {active.map((m) => (
          <DropdownMenuItem
            key={m.organization.id}
            onSelect={() => onSwitch(m.organization.id)}
          >
            <span className="flex-1 truncate">{m.organization.name}</span>
            {m.organization.id === currentUser?.organizationId && (
              <Check className="size-4" />
            )}
          </DropdownMenuItem>
        ))}
        {waiting.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Waiting for approval</DropdownMenuLabel>
            {waiting.map((m) => (
              <DropdownMenuItem
                key={m.organization.id}
                onSelect={(e) => {
                  e.preventDefault()
                  onCancel(m.organization.id)
                }}
              >
                <span className="flex-1 truncate">{m.organization.name}</span>
                <span className="flex items-center text-xs text-muted-foreground">
                  Cancel request <X className="ml-1 size-3" />
                </span>
              </DropdownMenuItem>
            ))}
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => navigate(routes.createOrganization())}
        >
          <Plus className="mr-2 size-4" /> Create organization
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate(routes.joinOrganization())}>
          <Search className="mr-2 size-4" /> Join an organization
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export default OrganizationSwitcher
