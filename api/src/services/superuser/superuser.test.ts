import type { Mock } from 'vitest'

import { ForbiddenError, UserInputError } from '@cedarjs/graphql-server'

import { db } from 'src/lib/db'
import { deleteReceiptObject } from 'src/services/receipts/receipts'

import { withoutPromiseTypes, signInAs } from '../../lib/authz.testHelpers'
import { myMemberships } from '../onboarding/onboarding'

import {
  managedOrganizations,
  managedUsers,
  manageUser,
  purgeOrganization,
  purgeUser,
} from './superuser'

vi.mock('src/services/receipts/receipts', () => ({
  deleteReceiptObject: vi.fn(),
}))

const deletedFiles = () =>
  (deleteReceiptObject as Mock).mock.calls.map(([url]) => url)

beforeEach(() => (deleteReceiptObject as Mock).mockClear())

const receiptA1 =
  'https://storage.googleapis.com/ecoexpense-receipts/receipts/a1.pdf'

// Time tracking rows that hang off a user and their organization
const addWorkData = async (userId: number, organizationId: number) => {
  const customer = await db.customer.create({
    data: { name: 'Customer', organizationId },
  })
  const rate = await db.rate.create({
    data: { rateType: 'HOURLY', rateAmount: 100, userId },
  })
  const report = await db.workReport.create({
    data: { userId, startDate: new Date(), endDate: new Date() },
  })
  await db.workEntry.create({
    data: {
      userId,
      rateId: rate.id,
      customerId: customer.id,
      workReportId: report.id,
      date: new Date(),
      duration: 1,
      description: 'Work',
    },
  })
}

describe('superuser user management', () => {
  scenario('authz', 'lists every user with their organization', async (s) => {
    signInAs(s.user.superuser)

    const result = (await managedUsers()) as { id: number }[]
    const memberA1 = result.find((u) => u.id === s.user.memberA1.id)

    expect(result).toHaveLength(Object.keys(s.user).length)
    expect(memberA1).toMatchObject({
      organizationName: 'Org A',
      role: 'MEMBER',
      tripCount: 2,
      expenseCount: 2,
    })
  })

  scenario(
    'authz',
    'organization counts include only trips filed in that organization',
    async (s) => {
      // multi belongs to A and B, and files this trip and expense in B
      const trip = await db.trip.create({
        data: {
          name: 'multi in B',
          startDate: '2024-11-19T00:00:00.000Z',
          endDate: '2024-11-20T00:00:00.000Z',
          userId: s.user.multi.id,
          projectId: s.project.B.id,
        },
      })
      await db.expense.create({
        data: {
          amount: 100,
          currency: 'NOK',
          nokAmount: 100,
          categoryId: s.expenseCategory.travel.id,
          tripId: trip.id,
          userId: s.user.multi.id,
        },
      })
      signInAs(s.user.superuser)

      const result = (await managedOrganizations()) as { name: string }[]

      expect(result).toMatchObject([
        { name: 'Org A', tripCount: 2, expenseCount: 2 },
        { name: 'Org B', tripCount: 2, expenseCount: 2 },
      ])
    }
  )

  scenario('authz', 'lists every organization with its size', async (s) => {
    signInAs(s.user.superuser)

    const result = (await managedOrganizations()) as { id: number }[]
    const orgA = result.find((o) => o.id === s.organization.A.id)

    expect(orgA).toMatchObject({
      userCount: 6,
      projectCount: 1,
      tripCount: 2,
      expenseCount: 2,
    })
  })

  scenario(
    'authz',
    'shows which organizations their admin deactivated',
    async (s) => {
      await db.organization.update({
        where: { id: s.organization.A.id },
        data: { status: 'INACTIVE', deactivatedAt: new Date() },
      })
      signInAs(s.user.superuser)

      const result = (await managedOrganizations()) as {
        name: string
        status: string
      }[]

      expect(result.map((o) => [o.name, o.status])).toEqual([
        ['Org A', 'INACTIVE'],
        ['Org B', 'ACTIVE'],
      ])
    }
  )

  scenario(
    'authz',
    'a superuser can change role, status and organization',
    async (s) => {
      signInAs(s.user.superuser)

      const result = await manageUser({
        id: s.user.pendingA.id,
        input: {
          role: 'ADMIN',
          status: 'ACTIVE',
          organizationId: s.organization.B.id,
        },
      })

      expect(result).toMatchObject({
        role: 'ADMIN',
        status: 'ACTIVE',
        organizationId: s.organization.B.id,
        organizationName: 'Org B',
      })
    }
  )

  scenario(
    'authz',
    'deactivating a member in one organization leaves their other memberships alone',
    async (s) => {
      signInAs(s.user.superuser)

      await manageUser({
        id: s.user.multi.id,
        input: { organizationId: s.organization.A.id, status: 'INACTIVE' },
      })

      signInAs(s.user.multi)
      expect(
        withoutPromiseTypes(await myMemberships()).map((m) => [
          m.organization.name,
          m.role,
          m.status,
        ])
      ).toEqual([
        ['Org A', 'MEMBER', 'INACTIVE'],
        ['Org B', 'ADMIN', 'ACTIVE'],
      ])
    }
  )

  scenario('authz', 'a superuser cannot change their own access', async (s) => {
    signInAs(s.user.superuser)

    await expect(
      manageUser({ id: s.user.superuser.id, input: { status: 'INACTIVE' } })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'deleting a user deletes their data', async (s) => {
    signInAs(s.user.superuser)
    await addWorkData(s.user.memberA1.id, s.organization.A.id)
    await db.project.update({
      where: { id: s.project.A.id },
      data: { createdById: s.user.memberA1.id },
    })

    const result = await purgeUser({ id: s.user.memberA1.id })

    expect(result).toEqual({ users: 1, projects: 0, trips: 2, expenses: 2 })
    expect(
      await db.user.findUnique({ where: { id: s.user.memberA1.id } })
    ).toBeNull()
    expect(
      await db.expense.count({ where: { userId: s.user.memberA1.id } })
    ).toBe(0)
    expect(await db.receipt.count()).toBe(0)
    expect(deletedFiles()).toEqual([receiptA1])
    expect(
      await db.workEntry.count({ where: { userId: s.user.memberA1.id } })
    ).toBe(0)
    // The project belongs to the organization, so it stays
    expect(
      await db.project.findUnique({ where: { id: s.project.A.id } })
    ).toMatchObject({ createdById: null })
    // Other users keep their data
    expect(
      await db.expense.count({ where: { userId: s.user.memberB.id } })
    ).toBe(1)
  })

  scenario('authz', 'a superuser cannot delete themselves', async (s) => {
    signInAs(s.user.superuser)

    await expect(purgeUser({ id: s.user.superuser.id })).rejects.toThrow(
      ForbiddenError
    )
  })

  scenario('authz', 'an admin cannot delete users through purge', async (s) => {
    signInAs(s.user.adminA)

    await expect(purgeUser({ id: s.user.memberA1.id })).rejects.toThrow(
      ForbiddenError
    )
  })

  scenario(
    'authz',
    'deleting a user is recorded in the audit log',
    async (s) => {
      signInAs(s.user.superuser)

      await purgeUser({ id: s.user.memberA2.id })

      expect(await db.auditLog.findMany()).toMatchObject([
        {
          action: 'user.purge',
          targetType: 'User',
          targetId: String(s.user.memberA2.id),
          actorUserId: s.user.superuser.id,
        },
      ])
    }
  )

  scenario(
    'authz',
    'deleting an organization deletes its users, projects, trips and expenses',
    async (s) => {
      signInAs(s.user.superuser)
      await addWorkData(s.user.adminA.id, s.organization.A.id)

      const result = await purgeOrganization({ id: s.organization.A.id })

      expect(result).toEqual({ users: 5, projects: 1, trips: 2, expenses: 2 })
      expect(
        await db.organization.findUnique({ where: { id: s.organization.A.id } })
      ).toBeNull()
      expect(
        await db.membership.count({
          where: { organizationId: s.organization.A.id },
        })
      ).toBe(0)
      // Organization B's customer and rate (from the scenario) stay
      expect(await db.customer.count()).toBe(1)
      expect(await db.rate.count()).toBe(1)
      expect(await db.workReport.count()).toBe(0)
      // Organization B is untouched
      expect(
        await db.membership.count({
          where: { organizationId: s.organization.B.id },
        })
      ).toBe(4)
      expect(await db.trip.count()).toBe(1)
      expect(deletedFiles()).toEqual([receiptA1])
    }
  )

  scenario(
    'authz',
    'receipt files are kept when the delete fails',
    async (s) => {
      signInAs(s.user.superuser)
      vi.spyOn(db, '$transaction').mockRejectedValueOnce(
        new Error('database down')
      )

      await expect(purgeUser({ id: s.user.memberA1.id })).rejects.toThrow(
        'database down'
      )
      expect(deletedFiles()).toEqual([])
    }
  )

  scenario(
    'authz',
    'a superuser cannot delete their own organization',
    async (s) => {
      signInAs(s.user.superuser)

      await expect(
        purgeOrganization({ id: s.organization.B.id })
      ).rejects.toThrow(ForbiddenError)
    }
  )

  scenario('authz', 'purging a missing user is an input error', async (s) => {
    signInAs(s.user.superuser)

    await expect(purgeUser({ id: 999999 })).rejects.toThrow(UserInputError)
  })
})
