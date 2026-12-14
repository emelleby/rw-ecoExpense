import * as React from 'react'

// import { UserButton } from '@clerk/clerk-react'
import { useApolloClient } from '@apollo/client'
import {
  AudioWaveform,
  Home,
  Inbox,
  BookOpen,
  Bot,
  Command,
  Frame,
  GalleryVerticalEnd,
  Map,
  PieChart,
  Settings2,
  SquareTerminal,
  FolderOpenDot,
  FlaskRound,
  UserCircle,
} from 'lucide-react'

import { NavLink, Link, routes } from '@redwoodjs/router'
import { useLocation } from '@redwoodjs/router'

import { useAuth } from 'src/auth'
import { QUERY as EXPENSES_QUERY } from 'src/components/Expense/ExpensesCell/ExpensesCell'
import { QUERY as NEW_EXPENSE_QUERY } from 'src/components/Expense/NewExpenseCell/NewExpenseCell'
import { NavMain } from 'src/components/NavMain'
import { NavProjects } from 'src/components/NavProjects'
import { NavUser } from 'src/components/NavUser'
import OrganizationSwitcher from 'src/components/OrganizationSwitcher/OrganizationSwitcher'
import { TeamSwitcher } from 'src/components/TeamSwitcher'
import {
  Sidebar,
  SidebarContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
  useSidebar,
} from 'src/components/ui/Sidebar'
import UserSidebarGroupCell from 'src/components/UserSidebarGroup/UserSidebarGroupCell'

// Menu items.
const items: {
  title: string
  url: string
  icon: typeof Home
  onlyAdmin?: boolean
}[] = [
  {
    title: 'Home',
    url: 'homey',
    icon: Home,
  },
  {
    title: 'Add Expense',
    url: 'newExpense',
    icon: Inbox,
  },
  {
    title: 'Expenses',
    url: 'expenses',
    icon: BookOpen,
  },
  {
    title: 'Profile',
    url: 'profile',
    icon: UserCircle,
  },
]
const data = {
  teams: [
    {
      name: 'Acme Inc',
      logo: GalleryVerticalEnd,
      plan: 'Enterprise',
    },
    {
      name: 'Acme Corp.',
      logo: AudioWaveform,
      plan: 'Startup',
    },
    {
      name: 'Evil Corp.',
      logo: Command,
      plan: 'Free',
    },
  ],
  navMain: [
    // {
    //   title: 'Building Your Application',
    //   url: 'home',
    // },
    {
      title: 'Tools',
      url: '#',
      icon: SquareTerminal,
      isActive: true,
      role: 'admin',
      items: [
        {
          title: 'Users',
          url: 'users',
        },
        {
          title: 'Organization',
          url: 'myOrganization',
        },
        {
          title: 'Reimbursements',
          url: 'reimbursementReview',
        },
        // {
        //   title: 'New Trip',
        //   url: 'newTrip',
        // },
      ],
    },

    {
      title: 'Superuser',
      url: '#',
      icon: Settings2,
      role: 'superuser',
      items: [
        {
          title: 'Test',
          url: 'test',
        },
        {
          title: 'Manage users',
          url: 'manageUsers',
        },
        {
          title: 'Organizations',
          url: 'organizations',
        },
        {
          title: 'Sectors',
          url: 'sectors',
        },
        {
          title: 'Tasks',
          url: 'tasks',
        },
      ],
    },
  ],
  projects: [
    {
      name: 'Home',
      url: 'http://localhost:8910/home',
      icon: Frame,
    },
    {
      name: 'Sales & Marketing',
      url: '#',
      icon: PieChart,
    },
    {
      name: 'Travel',
      url: '#',
      icon: Map,
    },
  ],
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { setOpenMobile } = useSidebar()
  const { pathname } = useLocation()
  const { hasRole } = useAuth()
  const client = useApolloClient()

  // Warm the page chunk (and Apollo cache where cheap) so navigation is instant
  const prefetch = {
    homey: () => import('src/pages/HomePage/HomePage'),
    profile: () => import('src/pages/ProfilePage/ProfilePage'),
    expenses: () => {
      import('src/pages/Expense/ExpensesPage/ExpensesPage')
      client.query({ query: EXPENSES_QUERY }).catch(() => {})
    },
    newExpense: () => {
      import('src/pages/Expense/NewExpensePage/NewExpensePage')
      client.query({ query: NEW_EXPENSE_QUERY }).catch(() => {})
    },
  }

  const handleLinkClick = () => {
    setOpenMobile(false)
  }

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <OrganizationSwitcher />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarMenu>
          {items.map(
            (item) =>
              (!item.onlyAdmin || hasRole('admin')) && (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton
                    asChild
                    data-active={pathname === routes[item.url]()}
                    className="pl-4"
                  >
                    <Link
                      to={routes[item.url]()}
                      onClick={handleLinkClick}
                      onMouseEnter={prefetch[item.url]}
                      onFocus={prefetch[item.url]}
                    >
                      <item.icon />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )
          )}
        </SidebarMenu>
        <UserSidebarGroupCell />
        {(hasRole('admin') || hasRole('superuser')) && (
          <NavMain items={data.navMain} />
        )}
        {/* <NavProjects projects={data.projects} /> */}
      </SidebarContent>
      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
