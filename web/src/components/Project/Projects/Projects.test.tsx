import { render, screen } from '@cedarjs/testing/web'

import Projects from './Projects'

const projects = [
  { id: 1, name: 'Project A', description: null, expenses: [] },
] as unknown as React.ComponentProps<typeof Projects>['projects']

const signIn = (role: 'ADMIN' | 'MEMBER') =>
  mockCurrentUser({
    id: 'user_test',
    dbUserId: 1,
    organizationId: 1,
    role,
    isSuperuser: false,
    status: 'ACTIVE',
    roles: [role.toLowerCase()],
  })

describe('Projects', () => {
  it('lets an admin edit and delete', async () => {
    signIn('ADMIN')
    render(<Projects projects={projects} />)

    expect(await screen.findByText('Edit')).toBeInTheDocument()
    expect(screen.getByText('Delete')).toBeInTheDocument()
  })

  it('lets a member only open and create projects', async () => {
    signIn('MEMBER')
    render(<Projects projects={projects} />)

    expect(await screen.findByText('Show')).toBeInTheDocument()
    expect(screen.getByText(/New Project/)).toBeInTheDocument()
    expect(screen.queryByText('Edit')).not.toBeInTheDocument()
    expect(screen.queryByText('Delete')).not.toBeInTheDocument()
  })
})
