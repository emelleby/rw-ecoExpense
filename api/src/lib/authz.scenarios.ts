// Two organizations and one user per role. See docs/auth-hardening-plan.md §4.4.
// Redwood loads the .scenarios file named after the test file, so test files
// use this by re-exporting `authz` from their own scenarios file.
type Org = 'A' | 'B'
type Status = 'ACTIVE' | 'PENDING' | 'INACTIVE'
type Role = 'ADMIN' | 'MEMBER' | null

// A user and their memberships; the first ACTIVE one is their active organization.
const userIn =
  (key: string, memberships: [Org, Status, Role][], isSuperuser = false) =>
  (scenario) => {
    const active = memberships.find(([, status]) => status === 'ACTIVE')
    return {
      data: {
        isSuperuser,
        clerkId: `clerk_${key}`,
        username: key,
        email: `${key}@example.com`,
        homeAddress: `${key} home`,
        iban: `IBAN-${key}`,
        activeOrganizationId: active
          ? scenario.organization[active[0]].id
          : null,
        Membership: {
          create: memberships.map(([org, status, role]) => ({
            organizationId: scenario.organization[org].id,
            status,
            role,
          })),
        },
      },
      include: { Membership: { orderBy: { id: 'asc' } } },
    }
  }

const user = (
  key: string,
  org: Org,
  status: Status = 'ACTIVE',
  role: Role = 'MEMBER',
  isSuperuser = false
) => userIn(key, [[org, status, role]], isSuperuser)

const trip =
  (owner: string, status = 'NOT_REQUESTED') =>
  (scenario) => ({
    data: {
      name: `${owner} ${status}`,
      startDate: '2024-11-19T00:00:00.000Z',
      endDate: '2024-11-20T00:00:00.000Z',
      reimbursementStatus: status as 'NOT_REQUESTED' | 'PENDING',
      userId: scenario.user[owner].id,
      projectId: scenario.project[owner === 'memberB' ? 'B' : 'A'].id,
    },
  })

const expense = (owner: string, tripKey: string) => (scenario) => ({
  data: {
    amount: 100,
    currency: 'NOK',
    nokAmount: 100,
    categoryId: scenario.expenseCategory.travel.id,
    tripId: scenario.trip[tripKey].id,
    projectId: scenario.project[owner === 'memberB' ? 'B' : 'A'].id,
    userId: scenario.user[owner].id,
  },
})

const workEntry = (owner: string, org: 'A' | 'B') => (scenario) => ({
  data: {
    date: '2024-11-19T00:00:00.000Z',
    duration: 2,
    description: `${owner} work`,
    userId: scenario.user[owner].id,
    rateId: scenario.rate[org].id,
    projectId: scenario.project[org].id,
  },
})

export const authz = defineScenario<{ data: unknown }, string, string>({
  organization: {
    A: { data: { regnr: '100000001', name: 'Org A' } },
    B: { data: { regnr: '100000002', name: 'Org B' } },
  },
  user: {
    adminA: user('adminA', 'A', 'ACTIVE', 'ADMIN'),
    memberA1: user('memberA1', 'A'),
    memberA2: user('memberA2', 'A'),
    pendingA: user('pendingA', 'A', 'PENDING', null),
    inactiveA: user('inactiveA', 'A', 'INACTIVE'),
    adminB: user('adminB', 'B', 'ACTIVE', 'ADMIN'),
    memberB: user('memberB', 'B'),
    superuser: user('superuser', 'B', 'ACTIVE', 'MEMBER', true),
    multi: userIn('multi', [
      ['A', 'ACTIVE', 'MEMBER'],
      ['B', 'ACTIVE', 'ADMIN'],
    ]),
  },
  project: {
    A: (scenario) => ({
      data: { name: 'Project A', organizationId: scenario.organization.A.id },
    }),
    B: (scenario) => ({
      data: { name: 'Project B', organizationId: scenario.organization.B.id },
    }),
  },
  customer: {
    A: (scenario) => ({
      data: { name: 'Customer A', organizationId: scenario.organization.A.id },
    }),
    B: (scenario) => ({
      data: { name: 'Customer B', organizationId: scenario.organization.B.id },
    }),
  },
  rate: {
    A: (scenario) => ({
      data: {
        rateType: 'HOURLY',
        rateAmount: 1000,
        customerId: scenario.customer.A.id,
      },
    }),
    B: (scenario) => ({
      data: {
        rateType: 'HOURLY',
        rateAmount: 2000,
        customerId: scenario.customer.B.id,
      },
    }),
  },
  workEntry: {
    A1: workEntry('memberA1', 'A'),
    B: workEntry('memberB', 'B'),
  },
  expenseCategory: {
    travel: { data: { name: 'Travel', norName: 'Reise' } },
  },
  trip: {
    draftA1: trip('memberA1'),
    pendingA1: trip('memberA1', 'PENDING'),
    draftB: trip('memberB'),
  },
  expense: {
    draftA1: expense('memberA1', 'draftA1'),
    pendingA1: expense('memberA1', 'pendingA1'),
    draftB: expense('memberB', 'draftB'),
  },
  receipt: {
    draftA1: (scenario) => ({
      data: {
        url: 'https://storage.googleapis.com/ecoexpense-receipts/receipts/a1.pdf',
        fileName: 'a1.pdf',
        fileType: 'application/pdf',
        expenseId: scenario.expense.draftA1.id,
      },
    }),
  },
})
