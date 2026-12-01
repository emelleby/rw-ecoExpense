// Shared fixtures for the authorization tests (docs/auth-hardening-plan.md, step T).
//
// Two organizations (A and B), one user per role, and a small set of trips,
// expenses and receipts that the access-matrix tests read and try to change.
//
// This file only holds data and a seed function. It is not a Redwood scenario
// file: tests import `seedAuthzScenario()` and call it themselves.
//
// Phase 0 shape: roles come from Clerk metadata (`clerkRoles`) and DB status.
// Phase 1 adds `role` / `isSuperuser` columns; add them to `UserSpec` then.

import { db } from 'src/lib/db'

export type OrgKey = 'A' | 'B'

export type UserKey =
  | 'adminA'
  | 'memberA1'
  | 'memberA2'
  | 'pendingA'
  | 'adminB'
  | 'memberB'
  | 'superuser'

export interface UserSpec {
  org: OrgKey
  clerkId: string
  status: 'ACTIVE' | 'INACTIVE'
  // Roles the Clerk session carries (Phase 0 source of truth for roles).
  clerkRoles: string[]
}

export const USER_SPECS: Record<UserKey, UserSpec> = {
  adminA: {
    org: 'A',
    clerkId: 'clerk_adminA',
    status: 'ACTIVE',
    clerkRoles: ['admin'],
  },
  memberA1: {
    org: 'A',
    clerkId: 'clerk_memberA1',
    status: 'ACTIVE',
    clerkRoles: ['member'],
  },
  memberA2: {
    org: 'A',
    clerkId: 'clerk_memberA2',
    status: 'ACTIVE',
    clerkRoles: ['member'],
  },
  pendingA: {
    org: 'A',
    clerkId: 'clerk_pendingA',
    status: 'INACTIVE',
    clerkRoles: ['member'],
  },
  adminB: {
    org: 'B',
    clerkId: 'clerk_adminB',
    status: 'ACTIVE',
    clerkRoles: ['admin'],
  },
  memberB: {
    org: 'B',
    clerkId: 'clerk_memberB',
    status: 'ACTIVE',
    clerkRoles: ['member'],
  },
  superuser: {
    org: 'B',
    clerkId: 'clerk_superuser',
    status: 'ACTIVE',
    clerkRoles: ['member', 'superuser'],
  },
}

export const ORG_NAMES: Record<OrgKey, { name: string; regnr: string }> = {
  A: { name: 'Authz Org A', regnr: '900000001' },
  B: { name: 'Authz Org B', regnr: '900000002' },
}

const CATEGORY = { name: 'Authz test category', norName: 'authz-test-category' }

export interface AuthzScenario {
  orgs: Record<OrgKey, { id: number; name: string }>
  users: Record<
    UserKey,
    { id: number; clerkId: string; organizationId: number; status: string }
  >
  projects: Record<OrgKey, { id: number }>
  trips: {
    memberA1Draft: { id: number; userId: number; reimbursementStatus: string } // NOT_REQUESTED, 1 expense, 1 receipt
    memberA1Pending: { id: number; userId: number; reimbursementStatus: string } // PENDING, 1 expense
    memberB: { id: number; userId: number; reimbursementStatus: string } // NOT_REQUESTED, 1 expense
  }
  expenses: {
    memberA1Draft: { id: number; userId: number; tripId: number }
    memberA1Pending: { id: number; userId: number; tripId: number }
    memberB: { id: number; userId: number; tripId: number }
  }
  receipts: {
    memberA1Draft: { id: number; expenseId: number }
  }
}

// Remove every row from every application table. Only runs under NODE_ENV=test,
// and only against the database Redwood's jest setup points at (TEST_DATABASE_URL,
// the Neon `test` branch). Never call this against `main` or `dev`.
const wipeAllTables = async () => {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('seedAuthzScenario may only run under NODE_ENV=test')
  }
  await db.$executeRawUnsafe(
    'TRUNCATE TABLE "Receipt", "Expense", "Trip", "ProductProject", "Product", "Project", "WorkEntry", "WorkReport", "Rate", "Department", "User", "Customer", "Organization", "ExpenseCategory", "Sector" RESTART IDENTITY CASCADE'
  )
}

/**
 * Wipes the test database and inserts the authorization scenario.
 * Call it at the start of each test (or in beforeEach) for a clean, known state.
 */
export const seedAuthzScenario = async (): Promise<AuthzScenario> => {
  await wipeAllTables()

  const category = await db.expenseCategory.create({ data: CATEGORY })

  const orgs = {} as AuthzScenario['orgs']
  for (const key of ['A', 'B'] as OrgKey[]) {
    orgs[key] = await db.organization.create({ data: ORG_NAMES[key] })
  }

  const users = {} as AuthzScenario['users']
  for (const key of Object.keys(USER_SPECS) as UserKey[]) {
    const spec = USER_SPECS[key]
    const user = await db.user.create({
      data: {
        clerkId: spec.clerkId,
        username: `authz-${key.toLowerCase()}`,
        email: `authz-${key.toLowerCase()}@test.invalid`,
        firstName: key,
        lastName: 'Authz',
        status: spec.status,
        organizationId: orgs[spec.org].id,
      },
    })
    users[key] = {
      id: user.id,
      clerkId: spec.clerkId,
      organizationId: user.organizationId,
      status: user.status,
    }
  }

  const projects = {
    A: await db.project.create({
      data: { name: 'Authz project A', organizationId: orgs.A.id },
    }),
    B: await db.project.create({
      data: { name: 'Authz project B', organizationId: orgs.B.id },
    }),
  }

  const makeTrip = (
    name: string,
    userId: number,
    projectId: number,
    status: string
  ) =>
    db.trip.create({
      data: {
        name,
        startDate: new Date('2026-01-10T00:00:00Z'),
        endDate: new Date('2026-01-12T00:00:00Z'),
        userId,
        projectId,
        reimbursementStatus: status as 'NOT_REQUESTED' | 'PENDING',
      },
    })

  const makeExpense = (
    tripId: number,
    userId: number,
    projectId: number,
    description: string
  ) =>
    db.expense.create({
      data: {
        description,
        amount: 100,
        currency: 'NOK',
        nokAmount: 100,
        date: new Date('2026-01-11T00:00:00Z'),
        categoryId: category.id,
        tripId,
        userId,
        projectId,
      },
    })

  const tripA1Draft = await makeTrip(
    'A1 draft trip',
    users.memberA1.id,
    projects.A.id,
    'NOT_REQUESTED'
  )
  const expenseA1Draft = await makeExpense(
    tripA1Draft.id,
    users.memberA1.id,
    projects.A.id,
    'A1 draft expense'
  )
  const receiptA1Draft = await db.receipt.create({
    data: {
      url: 'https://storage.test.invalid/authz/a1-draft.pdf',
      fileName: 'a1-draft.pdf',
      fileType: 'application/pdf',
      expenseId: expenseA1Draft.id,
    },
  })

  const tripA1Pending = await makeTrip(
    'A1 pending trip',
    users.memberA1.id,
    projects.A.id,
    'PENDING'
  )
  const expenseA1Pending = await makeExpense(
    tripA1Pending.id,
    users.memberA1.id,
    projects.A.id,
    'A1 pending expense'
  )

  const tripB = await makeTrip(
    'B trip',
    users.memberB.id,
    projects.B.id,
    'NOT_REQUESTED'
  )
  const expenseB = await makeExpense(
    tripB.id,
    users.memberB.id,
    projects.B.id,
    'B expense'
  )

  return {
    orgs,
    users,
    projects,
    trips: {
      memberA1Draft: tripA1Draft,
      memberA1Pending: tripA1Pending,
      memberB: tripB,
    },
    expenses: {
      memberA1Draft: expenseA1Draft,
      memberA1Pending: expenseA1Pending,
      memberB: expenseB,
    },
    receipts: {
      memberA1Draft: receiptA1Draft,
    },
  }
}
