import { fireEvent, render, screen, within } from '@cedarjs/testing/web'

import Project from './Project'

const anna = { id: 1, email: 'anna@x.no', firstName: 'Anna', lastName: 'Aas' }
const bo = { id: 2, email: 'bo@x.no', firstName: null, lastName: null }

const expense = (id: number, name: string, nokAmount: number, co2: number) => ({
  id,
  nokAmount,
  totalCo2Emissions: co2,
  category: { id, name },
})

const trip = (id: number, name: string, user, status: string, expenses) => ({
  id,
  name,
  user,
  startDate: `2026-0${id}-01T00:00:00.000Z`,
  endDate: `2026-0${id}-03T00:00:00.000Z`,
  reimbursementStatus: status,
  expenses,
})

const project = {
  id: 1,
  name: 'Project A',
  description: 'About A',
  active: true,
  organizationId: 1,
  createdBy: { ...anna, username: 'anna' },
  createdAt: '2026-01-01T00:00:00.000Z',
  trips: [
    trip(1, 'Oslo', anna, 'PENDING', [
      expense(1, 'Flights', 100, 20),
      expense(2, 'Groceries', 50, 5),
    ]),
    trip(2, 'Bergen', bo, 'REIMBURSED', [expense(3, 'Flights', 300, 70)]),
  ],
} as unknown as React.ComponentProps<typeof Project>['project']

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

const metric = (title: string) =>
  screen.getByText(title).parentElement.parentElement

beforeAll(() => {
  // Radix Select calls this; jsdom does not have it
  Element.prototype.scrollIntoView = jest.fn()
})

describe('Project', () => {
  it('shows totals and the status of each trip', async () => {
    signIn('ADMIN')
    render(<Project project={project} />)
    await screen.findByLabelText('Member')

    expect(screen.getByRole('link', { name: 'Edit' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()

    expect(metric('Total cost')).toHaveTextContent('NOK 450')
    expect(metric('Total emissions')).toHaveTextContent('95 kg CO₂e')
    expect(screen.getByRole('row', { name: /Oslo/ })).toHaveTextContent(
      'Pending'
    )
    expect(screen.getByRole('row', { name: /Bergen/ })).toHaveTextContent(
      'Reimbursed'
    )
  })

  it('lets an admin filter everything on one member', async () => {
    signIn('ADMIN')
    render(<Project project={project} />)

    fireEvent.keyDown(await screen.findByLabelText('Member'), { key: 'Enter' })
    const list = await screen.findByRole('listbox')
    // A member without a name is listed by email
    fireEvent.keyDown(within(list).getByRole('option', { name: 'bo@x.no' }), {
      key: 'Enter',
    })

    expect(metric('Total cost')).toHaveTextContent('NOK 300')
    expect(metric('Total emissions')).toHaveTextContent('70 kg CO₂e')
    expect(screen.queryByText('Oslo')).not.toBeInTheDocument()
    expect(screen.getByText('Bergen')).toBeInTheDocument()
  })

  it('shows a member no filter, member column, Edit or Delete', async () => {
    signIn('MEMBER')
    render(
      <Project project={{ ...project, trips: project.trips.slice(0, 1) }} />
    )

    expect(
      await screen.findByText('Showing your own trips in this project.')
    ).toBeInTheDocument()
    expect(screen.queryByText('Member')).not.toBeInTheDocument()
    expect(screen.queryByText('Edit')).not.toBeInTheDocument()
    expect(screen.queryByText('Delete')).not.toBeInTheDocument()
    expect(metric('Total cost')).toHaveTextContent('NOK 150')
  })

  it('renders a project without trips', async () => {
    signIn('MEMBER')
    render(<Project project={{ ...project, trips: [] }} />)

    expect(
      await screen.findByText(/No trips in this project yet/)
    ).toBeInTheDocument()
  })
})
