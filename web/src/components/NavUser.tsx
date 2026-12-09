import { useClerk } from '@clerk/clerk-react'
import { ChevronsUpDown, LogOut, Settings, UserCircle } from 'lucide-react'

import { navigate, routes } from '@redwoodjs/router'

import { useAuth } from 'src/auth'
import { Avatar, AvatarFallback, AvatarImage } from 'src/components/ui/Avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'src/components/ui/DropdownMenu'
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from 'src/components/ui/Sidebar'

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('') || '?'

const UserIdentity = ({
  name,
  email,
  avatar,
}: {
  name: string
  email: string
  avatar?: string
}) => (
  <>
    <Avatar className="h-8 w-8 rounded-lg">
      <AvatarImage src={avatar} alt={name} />
      <AvatarFallback className="rounded-lg">{initials(name)}</AvatarFallback>
    </Avatar>
    <div className="grid flex-1 text-left text-sm leading-tight">
      <span className="truncate font-semibold">{name}</span>
      <span className="truncate text-xs text-muted-foreground">{email}</span>
    </div>
  </>
)

export function NavUser() {
  const { isMobile, setOpenMobile } = useSidebar()
  const { userMetadata, logOut } = useAuth()
  const { openUserProfile } = useClerk()

  const fullName = [userMetadata?.firstName, userMetadata?.lastName]
    .filter(Boolean)
    .join(' ')
  const email =
    userMetadata?.primaryEmailAddress?.emailAddress ??
    userMetadata?.emailAddresses?.[0]?.emailAddress ??
    ''
  const user = {
    name: fullName || userMetadata?.username || email.split('@')[0] || 'User',
    email,
    avatar: userMetadata?.imageUrl,
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              tooltip={user.name}
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <UserIdentity {...user} />
              <ChevronsUpDown className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-[--radix-dropdown-menu-trigger-width] min-w-56 rounded-lg"
            side={isMobile ? 'bottom' : 'right'}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                <UserIdentity {...user} />
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                onSelect={() => {
                  setOpenMobile(false)
                  navigate(routes.profile())
                }}
              >
                <UserCircle />
                Profile
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => openUserProfile()}>
                <Settings />
                Manage account
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => logOut()}>
              <LogOut />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
