import type { Prisma } from '@prisma/client'
import type { MutationResolvers, QueryResolvers } from 'types/graphql'

import { ForbiddenError, UserInputError } from '@redwoodjs/graphql-server'

import { audit, IN_ORG, requireSuperuser } from 'src/lib/authz'
import { db } from 'src/lib/db'
import { OLDEST_FIRST } from 'src/lib/memberships'
import { deleteReceiptObject } from 'src/services/receipts/receipts'

// Superuser tools for cleaning up test data. Deletes are hard and cascade:
// a user takes their trips, expenses, receipts and time tracking with them;
// an organization takes its users, projects and everything below them.
// Receipt files are removed from Cloud Storage once the transaction commits.

const userSelect = {
  id: true,
  clerkId: true,
  username: true,
  email: true,
  firstName: true,
  lastName: true,
  isSuperuser: true,
  Membership: {
    orderBy: OLDEST_FIRST,
    include: { Organization: { select: { name: true } } },
  },
  _count: { select: { Trip: true, Expense: true } },
} satisfies Prisma.UserSelect

// ponytail: one row per user showing their oldest membership; 3.4 brings per-membership management
const toManagedUser = ({
  Membership: [m],
  _count,
  ...user
}: Prisma.UserGetPayload<{ select: typeof userSelect }>) => ({
  ...user,
  role: m?.role ?? null,
  status: m?.status ?? null,
  organizationId: m?.organizationId ?? null,
  organizationName: m?.Organization.name ?? null,
  tripCount: _count.Trip,
  expenseCount: _count.Expense,
})

export const managedUsers: QueryResolvers['managedUsers'] = async () => {
  requireSuperuser()

  const users = await db.user.findMany({
    select: userSelect,
    orderBy: { username: 'asc' },
  })
  return users.map(toManagedUser)
}

export const managedOrganizations: QueryResolvers['managedOrganizations'] =
  async () => {
    requireSuperuser()

    const organizations = await db.organization.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { Membership: true, Project: true } } },
    })

    return Promise.all(
      organizations.map(async ({ _count, ...organization }) => {
        // Counted by where the record was filed, not by who filed it: a user can be in several organizations
        const [tripCount, expenseCount] = await Promise.all([
          db.trip.count({ where: IN_ORG.trip(organization.id) }),
          db.expense.count({ where: IN_ORG.expense(organization.id) }),
        ])
        return {
          ...organization,
          userCount: _count.Membership,
          projectCount: _count.Project,
          tripCount,
          expenseCount,
        }
      })
    )
  }

export const manageUser: MutationResolvers['manageUser'] = async ({
  id,
  input,
}) => {
  requireSuperuser()

  if (id === context.currentUser.dbUserId) {
    throw new ForbiddenError('You cannot change your own account here')
  }

  // role, status and organization belong to a membership: the one in that organization, else the oldest one
  // (which moves there). A user without memberships gets one.
  const { role, status, organizationId, ...profile } = input
  const memberships = await db.membership.findMany({
    where: { userId: id },
    orderBy: OLDEST_FIRST,
  })
  const target =
    memberships.find((m) => m.organizationId === organizationId) ??
    memberships[0]
  const membership = {
    role,
    status,
    organizationId: organizationId ?? undefined,
  }

  const user = await db.user.update({
    where: { id },
    data: {
      ...profile,
      Membership: target
        ? { update: { where: { id: target.id }, data: membership } }
        : organizationId
          ? { create: membership }
          : undefined,
    },
    select: userSelect,
  })
  return toManagedUser(user)
}

// The transaction client of our extended `db`
type Tx = Omit<
  typeof db,
  '$extends' | '$transaction' | '$connect' | '$disconnect' | '$on' | '$use'
>

// Deletes the users and everything that belongs to them. Rows owned by the
// users' organization (projects, customers) are left alone.
// Deletes the receipt rows and returns their file URLs, so the files can be
// removed from storage after the transaction commits
const deleteReceipts = async (tx: Tx, where: Prisma.ReceiptWhereInput) => {
  const receipts = await tx.receipt.findMany({ where, select: { url: true } })
  await tx.receipt.deleteMany({ where })
  return receipts.map((r) => r.url)
}

// Never throws (deleteReceiptObject logs failures); a few at a time to stay
// gentle on the storage API
const deleteReceiptFiles = async (urls: string[]) => {
  for (let i = 0; i < urls.length; i += 10) {
    await Promise.all(urls.slice(i, i + 10).map(deleteReceiptObject))
  }
}

const deleteUsers = async (tx: Tx, userIds: number[]) => {
  const trips = { userId: { in: userIds } }
  const expenses = {
    OR: [{ userId: { in: userIds } }, { Trip: trips }],
  } satisfies Prisma.ExpenseWhereInput

  const receiptUrls = await deleteReceipts(tx, { Expense: expenses })
  const { count: expenseCount } = await tx.expense.deleteMany({
    where: expenses,
  })
  const { count: tripCount } = await tx.trip.deleteMany({ where: trips })

  await tx.workEntry.deleteMany({
    where: {
      OR: [
        { userId: { in: userIds } },
        { rate: { userId: { in: userIds } } },
        { workReport: { userId: { in: userIds } } },
      ],
    },
  })
  await tx.workReport.deleteMany({ where: { userId: { in: userIds } } })
  await tx.rate.deleteMany({ where: { userId: { in: userIds } } })
  await tx.project.updateMany({
    where: { createdById: { in: userIds } },
    data: { createdById: null },
  })
  const { count: userCount } = await tx.user.deleteMany({
    where: { id: { in: userIds } },
  })

  return {
    counts: { users: userCount, trips: tripCount, expenses: expenseCount },
    receiptUrls,
  }
}

export const purgeUser: MutationResolvers['purgeUser'] = async ({ id }) => {
  requireSuperuser()

  if (id === context.currentUser.dbUserId) {
    throw new ForbiddenError('You cannot delete your own account')
  }

  const user = await db.user.findUnique({ where: { id } })
  if (!user) throw new UserInputError(`User ${id} does not exist`)

  const { result, receiptUrls } = await db.$transaction(async (tx) => {
    const { counts, receiptUrls } = await deleteUsers(tx, [id])
    const result = { ...counts, projects: 0 }
    await audit(
      'user.purge',
      'User',
      id,
      { email: user.email, ...result, receipts: receiptUrls.length },
      tx
    )
    return { result, receiptUrls }
  })

  await deleteReceiptFiles(receiptUrls)
  return result
}

export const purgeOrganization: MutationResolvers['purgeOrganization'] =
  async ({ id }) => {
    requireSuperuser()

    if (id === context.currentUser.organizationId) {
      throw new ForbiddenError('You cannot delete your own organization')
    }

    const organization = await db.organization.findUnique({ where: { id } })
    if (!organization) {
      throw new UserInputError(`Organization ${id} does not exist`)
    }

    const { result, receiptUrls } = await db.$transaction(
      async (tx) => {
        // Users who belong to no other organization go with it; the others only lose this membership
        const users = await tx.user.findMany({
          where: {
            Membership: {
              some: { organizationId: id },
              every: { organizationId: id },
            },
          },
          select: { id: true },
        })
        await tx.membership.deleteMany({ where: { organizationId: id } })
        const inOrg = { organizationId: id }
        const projects = { Project: inOrg }

        // Trips and expenses filed against the organization's projects,
        // whoever made them, go with the organization
        const projectExpenses = {
          OR: [projects, { Trip: projects }],
        } satisfies Prisma.ExpenseWhereInput
        const projectReceiptUrls = await deleteReceipts(tx, {
          Expense: projectExpenses,
        })
        const { count: projectExpenseCount } = await tx.expense.deleteMany({
          where: projectExpenses,
        })
        const { count: projectTripCount } = await tx.trip.deleteMany({
          where: projects,
        })

        await tx.workEntry.deleteMany({
          where: {
            OR: [
              { project: inOrg },
              { customer: inOrg },
              { Department: inOrg },
              { Product: inOrg },
              { rate: { OR: [inOrg, { customer: inOrg }] } },
            ],
          },
        })
        await tx.rate.deleteMany({
          where: { OR: [inOrg, { customer: inOrg }] },
        })
        await tx.productProject.deleteMany({
          where: { OR: [{ product: inOrg }, { project: inOrg }] },
        })
        await tx.product.deleteMany({
          where: { OR: [inOrg, { project: inOrg }] },
        })
        await tx.customer.deleteMany({ where: inOrg })

        const { counts: deleted, receiptUrls: userReceiptUrls } =
          await deleteUsers(
            tx,
            users.map((u) => u.id)
          )

        const { count: projectCount } = await tx.project.deleteMany({
          where: inOrg,
        })
        await tx.project.updateMany({
          where: { Department: inOrg },
          data: { departmentId: null },
        })
        await tx.department.deleteMany({ where: inOrg })
        await tx.organization.delete({ where: { id } })

        const result = {
          users: deleted.users,
          projects: projectCount,
          trips: deleted.trips + projectTripCount,
          expenses: deleted.expenses + projectExpenseCount,
        }
        await audit(
          'organization.purge',
          'Organization',
          id,
          {
            name: organization.name,
            ...result,
            receipts: projectReceiptUrls.length + userReceiptUrls.length,
          },
          tx
        )
        return {
          result,
          receiptUrls: [...projectReceiptUrls, ...userReceiptUrls],
        }
      },
      { timeout: 30000 }
    )

    await deleteReceiptFiles(receiptUrls)
    return result
  }
