import type { Trip } from '@prisma/client'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'

import { seenAs, signInAs } from '../../lib/authz.testHelpers'
import { switchOrganization } from '../onboarding/onboarding'

import {
  trips,
  trip,
  tripsByUser,
  topTripsByUser,
  createTrip,
  updateTrip,
  deleteTrip,
  createShareLink,
  revokeShareLink,
  updateReimbursementStatus,
  sharedTripReport,
} from './trips'

// Generated boilerplate tests do not account for all circumstances
// and can fail without adjustments, e.g. Float.
//           Please refer to the RedwoodJS Testing Docs:
//       https://redwoodjs.com/docs/testing#testing-services
// https://redwoodjs.com/docs/testing#jest-expect-type-considerations

describe('trips', () => {
  scenario('authz', 'returns all my trips', async (s) => {
    signInAs(s.user.memberA1)

    const result = await trips()

    expect(result.map((t) => t.id).sort()).toEqual(
      [s.trip.draftA1.id, s.trip.pendingA1.id].sort()
    )
  })

  scenario('authz', 'returns a single trip', async (s) => {
    signInAs(s.user.memberA1)

    const result = await trip({ id: s.trip.draftA1.id })

    expect(result.name).toEqual('memberA1 NOT_REQUESTED')
  })

  scenario('authz', 'creates a trip', async (s) => {
    signInAs(s.user.memberA1)

    const result = await createTrip({
      input: {
        name: 'String',
        startDate: '2024-11-19T23:29:58.047Z',
        endDate: '2024-11-19T23:29:58.047Z',
        projectId: s.project.A.id,
      },
    })

    expect(result.name).toEqual('String')
    expect(result.startDate).toEqual(new Date('2024-11-19T23:29:58.047Z'))
    expect(result.endDate).toEqual(new Date('2024-11-19T23:29:58.047Z'))
    expect(result.userId).toEqual(s.user.memberA1.id)
  })

  scenario('authz', 'updates a trip', async (s) => {
    signInAs(s.user.memberA1)

    const result = await updateTrip({
      id: s.trip.draftA1.id,
      input: { name: 'String2' },
    })

    expect(result.name).toEqual('String2')
  })

  scenario('authz', 'updates trip isPrivate', async (s) => {
    signInAs(s.user.memberA1)

    const result = await updateTrip({
      id: s.trip.draftA1.id,
      input: { isPrivate: true },
    })

    expect(result.isPrivate).toEqual(true)

    const persisted = (await trip({ id: s.trip.draftA1.id })) as Trip
    expect(persisted.isPrivate).toEqual(true)

    await updateTrip({
      id: s.trip.draftA1.id,
      input: { isPrivate: false },
    })

    const toggledBack = (await trip({ id: s.trip.draftA1.id })) as Trip
    expect(toggledBack.isPrivate).toEqual(false)
  })

  scenario('authz', 'deletes a trip', async (s) => {
    signInAs(s.user.memberA1)
    // A trip with expenses cannot be deleted; clear them first
    await db.receipt.deleteMany({})
    await db.expense.deleteMany({ where: { tripId: s.trip.draftA1.id } })

    await deleteTrip({ id: s.trip.draftA1.id })

    expect((await trips()).map((t) => t.id)).toEqual([s.trip.pendingA1.id])
  })

  scenario('authz', 'creates a share link', async (s) => {
    signInAs(s.user.memberA1)

    const result = await createShareLink({ tripId: s.trip.draftA1.id })

    expect(typeof result.shareToken).toEqual('string')
    expect(result.shareToken?.length).toBeGreaterThan(0)

    const persisted = (await trip({ id: s.trip.draftA1.id })) as Trip
    expect(persisted.shareToken).toEqual(result.shareToken)
  })

  scenario('authz', 'revokes a share link', async (s) => {
    signInAs(s.user.memberA1)
    await createShareLink({ tripId: s.trip.draftA1.id })

    const result = await revokeShareLink({ tripId: s.trip.draftA1.id })

    expect(result.shareToken).toEqual(null)

    const persisted = (await trip({ id: s.trip.draftA1.id })) as Trip
    expect(persisted.shareToken).toEqual(null)
  })

  scenario('authz', 'clears shareToken when trip is marked reimbursed', async (s) => {
    signInAs(s.user.memberA1)
    await createShareLink({ tripId: s.trip.draftA1.id })

    const pending = await updateReimbursementStatus({
      id: s.trip.draftA1.id,
      reimbursementStatus: 'PENDING',
    })

    expect(pending).toEqual(true)
    expect((await trip({ id: s.trip.draftA1.id })).shareToken).not.toEqual(null)

    signInAs(s.user.adminA)
    const reimbursed = await updateReimbursementStatus({
      id: s.trip.draftA1.id,
      reimbursementStatus: 'REIMBURSED',
    })

    expect(reimbursed).toEqual(true)

    signInAs(s.user.memberA1)
    const afterReimbursed = (await trip({ id: s.trip.draftA1.id })) as Trip
    expect(afterReimbursed.reimbursementStatus).toEqual('REIMBURSED')
    expect(afterReimbursed.shareToken).toEqual(null)
  })

})

describe('shared report', () => {
  const shareAndSignOut = async (s) => {
    signInAs(s.user.memberA1)
    const { shareToken } = await createShareLink({ tripId: s.trip.draftA1.id })
    mockCurrentUser(null)
    return shareToken as string
  }

  scenario(
    'authz',
    "anyone with the link can see the report, the owner's payment details and the expenses",
    async (s) => {
      const report = await sharedTripReport({ token: await shareAndSignOut(s) })

      expect(report).toMatchObject({
        name: 'memberA1 NOT_REQUESTED',
        reimbursementStatus: 'NOT_REQUESTED',
        projectName: 'Project A',
        owner: {
          email: 'memberA1@example.com',
          homeAddress: 'memberA1 home',
          iban: 'IBAN-memberA1',
        },
        expenses: [
          {
            nokAmount: 100,
            categoryName: 'Travel',
            receiptUrl:
              'https://storage.googleapis.com/ecoexpense-receipts/receipts/a1.pdf',
          },
        ],
      })
    }
  )

  scenario(
    'authz',
    'the shared report contains only the documented fields',
    async (s) => {
      const report = await sharedTripReport({ token: await shareAndSignOut(s) })

      expect(Object.keys(report).sort()).toEqual([
        'approvedDate',
        'description',
        'endDate',
        'expenses',
        'name',
        'owner',
        'projectName',
        'reimbursementStatus',
        'secondaryCurrency',
        'startDate',
        'transactionId',
      ])
      expect(Object.keys(report.owner).sort()).toEqual([
        'bankAccount',
        'email',
        'firstName',
        'homeAddress',
        'iban',
        'internationalAccountName',
        'internationalBankAddress',
        'lastName',
        'swiftBic',
        'workAddress',
      ])
      expect(Object.keys(report.expenses[0]).sort()).toEqual([
        'categoryName',
        'date',
        'description',
        'kwh',
        'merchant',
        'nokAmount',
        'receiptUrl',
        'scope1Co2Emissions',
        'scope2Co2Emissions',
        'scope3Co2Emissions',
        'secondaryAmount',
        'totalCo2Emissions',
      ])
    }
  )

  scenario('authz', 'an unknown link shows nothing', async () => {
    mockCurrentUser(null)
    expect(await sharedTripReport({ token: 'no-such-token' })).toEqual(null)
  })

  scenario('authz', 'a revoked link shows nothing', async (s) => {
    signInAs(s.user.memberA1)
    const { shareToken } = await createShareLink({ tripId: s.trip.draftA1.id })
    await revokeShareLink({ tripId: s.trip.draftA1.id })
    mockCurrentUser(null)

    expect(await sharedTripReport({ token: shareToken as string })).toEqual(null)
  })

  scenario('authz', 'a link stops working once the trip is reimbursed', async (s) => {
    signInAs(s.user.memberA1)
    const { shareToken } = await createShareLink({ tripId: s.trip.draftA1.id })
    await updateReimbursementStatus({
      id: s.trip.draftA1.id,
      reimbursementStatus: 'PENDING',
    })
    signInAs(s.user.adminA)
    await updateReimbursementStatus({
      id: s.trip.draftA1.id,
      reimbursementStatus: 'REIMBURSED',
    })
    mockCurrentUser(null)

    expect(await sharedTripReport({ token: shareToken as string })).toEqual(null)
  })
})

describe('access', () => {
  scenario('authz', "a member cannot update another member's trip", async (s) => {
    signInAs(s.user.memberA2)

    await expect(
      updateTrip({ id: s.trip.draftA1.id, input: { name: 'Hacked' } })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', "a member cannot delete another member's trip", async (s) => {
    signInAs(s.user.memberA2)

    await expect(
      deleteTrip({ id: s.trip.draftB.id })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', "a member cannot share another member's trip", async (s) => {
    signInAs(s.user.memberA2)

    await expect(
      createShareLink({ tripId: s.trip.draftA1.id })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'a new trip always belongs to the signed-in user', async (s) => {
    signInAs(s.user.memberA1)

    const result = await createTrip({
      input: {
        name: 'New',
        startDate: '2024-11-19T00:00:00.000Z',
        endDate: '2024-11-20T00:00:00.000Z',
        userId: s.user.memberA2.id,
        projectId: s.project.A.id,
      },
    })

    expect(result.userId).toEqual(s.user.memberA1.id)
  })

  scenario('authz', 'a new trip cannot start out as reimbursed', async (s) => {
    signInAs(s.user.memberA1)

    const result = await createTrip({
      input: {
        name: 'New',
        startDate: '2024-11-19T00:00:00.000Z',
        endDate: '2024-11-20T00:00:00.000Z',
        userId: s.user.memberA1.id,
        projectId: s.project.A.id,
        reimbursementStatus: 'REIMBURSED',
      },
    })

    expect(result.reimbursementStatus).toEqual('NOT_REQUESTED')
  })

  scenario('authz', 'updating a trip cannot change its owner or approval', async (s) => {
    signInAs(s.user.memberA1)

    const result = await updateTrip({
      id: s.trip.draftA1.id,
      input: {
        userId: s.user.memberA2.id,
        reimbursementStatus: 'REIMBURSED',
        approvedDate: '2024-11-21T00:00:00.000Z',
        transactionId: 'TX-1',
      },
    })

    expect(result).toMatchObject({
      userId: s.user.memberA1.id,
      reimbursementStatus: 'NOT_REQUESTED',
      approvedDate: null,
      transactionId: null,
    })
  })

  scenario('authz', 'the trip list shows only my own trips', async (s) => {
    signInAs(s.user.memberA2)

    expect(await trips()).toEqual([])
  })

  scenario('authz', 'a member cannot approve their own reimbursement request', async (s) => {
    signInAs(s.user.memberA1)

    await expect(
      updateReimbursementStatus({
        id: s.trip.pendingA1.id,
        reimbursementStatus: 'REIMBURSED',
      })
    ).rejects.toThrow(ForbiddenError)

    signInAs(s.user.memberA1)
    const unchanged = await trip({ id: s.trip.pendingA1.id })
    expect(unchanged.reimbursementStatus).toEqual('PENDING')
  })

  scenario('authz', 'a member can submit and withdraw their own request', async (s) => {
    signInAs(s.user.memberA1)

    await updateReimbursementStatus({
        id: s.trip.draftA1.id,
        reimbursementStatus: 'PENDING',
      })
    expect((await trip({ id: s.trip.draftA1.id })).reimbursementStatus).toEqual(
      'PENDING'
    )

    await updateReimbursementStatus({
        id: s.trip.draftA1.id,
        reimbursementStatus: 'NOT_REQUESTED',
      })
    expect((await trip({ id: s.trip.draftA1.id })).reimbursementStatus).toEqual(
      'NOT_REQUESTED'
    )
  })

  scenario('authz', "a member cannot change the status of another member's trip", async (s) => {
    signInAs(s.user.memberA2)

    await expect(
      updateReimbursementStatus({
        id: s.trip.pendingA1.id,
        reimbursementStatus: 'NOT_REQUESTED',
      })
    ).rejects.toThrow(ForbiddenError)

    signInAs(s.user.memberA1)
    const unchanged = await trip({ id: s.trip.pendingA1.id })
    expect(unchanged.reimbursementStatus).toEqual('PENDING')
  })

  scenario('authz', 'an admin can mark a pending request in their organization as reimbursed', async (s) => {
    signInAs(s.user.adminA)

    await updateReimbursementStatus({
        id: s.trip.pendingA1.id,
        reimbursementStatus: 'REIMBURSED',
      })

    signInAs(s.user.memberA1)
    const result = await trip({ id: s.trip.pendingA1.id })
    expect(result.reimbursementStatus).toEqual('REIMBURSED')
  })

  scenario('authz', 'an admin cannot mark a request in another organization as reimbursed', async (s) => {
    signInAs(s.user.adminB)

    await expect(
      updateReimbursementStatus({
        id: s.trip.pendingA1.id,
        reimbursementStatus: 'REIMBURSED',
      })
    ).rejects.toThrow(ForbiddenError)

    signInAs(s.user.memberA1)
    const unchanged = await trip({ id: s.trip.pendingA1.id })
    expect(unchanged.reimbursementStatus).toEqual('PENDING')
  })

  scenario('authz', 'a request can only move along the allowed steps', async (s) => {
    signInAs(s.user.memberA1)

    await expect(
      updateReimbursementStatus({
        id: s.trip.draftA1.id,
        reimbursementStatus: 'RECEIVED',
      })
    ).rejects.toThrow(ForbiddenError)

    signInAs(s.user.adminA)
    await expect(
      updateReimbursementStatus({
        id: s.trip.draftA1.id,
        reimbursementStatus: 'REIMBURSED',
      })
    ).rejects.toThrow(ForbiddenError)

    signInAs(s.user.memberA1)
    const unchanged = await trip({ id: s.trip.draftA1.id })
    expect(unchanged.reimbursementStatus).toEqual('NOT_REQUESTED')
  })

  scenario('authz', 'a pending user cannot list trips', async (s) => {
    signInAs(s.user.pendingA)

    await expect(async () => trips()).rejects.toThrow(
      'Your membership is not active'
    )
  })

  scenario('authz', "a member cannot read another member's trip", async (s) => {
    signInAs(s.user.memberA2)

    await expect(trip({ id: s.trip.draftA1.id })).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', "a user from another organization cannot read a trip", async (s) => {
    signInAs(s.user.adminB)

    await expect(trip({ id: s.trip.draftA1.id })).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'a pending user cannot read a trip', async (s) => {
    signInAs(s.user.pendingA)

    await expect(trip({ id: s.trip.draftA1.id })).rejects.toThrow(
      'Your membership is not active'
    )
  })

  scenario('authz', "an admin can read a member's trip in their organization", async (s) => {
    signInAs(s.user.adminA)

    expect((await trip({ id: s.trip.draftA1.id })).name).toEqual(
      'memberA1 NOT_REQUESTED'
    )
  })

  scenario('authz', "an admin sees trips by the trip's organization, not the owner's", async (s) => {
    // memberA1 (org A) has a trip on org B's project
    await db.trip.update({
      where: { id: s.trip.draftA1.id },
      data: { projectId: s.project.B.id },
    })

    signInAs(s.user.adminA)
    await expect(trip({ id: s.trip.draftA1.id })).rejects.toThrow(ForbiddenError)

    signInAs(s.user.adminB)
    expect((await trip({ id: s.trip.draftA1.id })).name).toEqual(
      'memberA1 NOT_REQUESTED'
    )
  })

  scenario('authz', "a member cannot create a trip on another organization's project", async (s) => {
    signInAs(s.user.memberA1)

    await expect(
      createTrip({
        input: {
          name: 'New',
          startDate: '2024-11-19T00:00:00.000Z',
          endDate: '2024-11-20T00:00:00.000Z',
          projectId: s.project.B.id,
        },
      })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'a pending user cannot create a trip', async (s) => {
    signInAs(s.user.pendingA)

    await expect(
      createTrip({
        input: {
          name: 'New',
          startDate: '2024-11-19T00:00:00.000Z',
          endDate: '2024-11-20T00:00:00.000Z',
          projectId: s.project.A.id,
        },
      })
    ).rejects.toThrow('Your membership is not active')
  })

  scenario('authz', 'the owner cannot change a trip that is waiting for approval', async (s) => {
    signInAs(s.user.memberA1)

    await expect(
      updateTrip({ id: s.trip.pendingA1.id, input: { name: 'Changed' } })
    ).rejects.toThrow('Cannot modify a trip that is pending')

    expect((await trip({ id: s.trip.pendingA1.id })).name).toEqual(
      'memberA1 PENDING'
    )
  })

  scenario('authz', "a user from another organization cannot update a trip", async (s) => {
    signInAs(s.user.memberB)

    await expect(
      updateTrip({ id: s.trip.draftA1.id, input: { name: 'Hacked' } })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', "a member cannot delete another member's trip in their organization", async (s) => {
    signInAs(s.user.memberA2)

    await expect(deleteTrip({ id: s.trip.draftA1.id })).rejects.toThrow(
      ForbiddenError
    )

    signInAs(s.user.memberA1)
    expect(await trip({ id: s.trip.draftA1.id })).not.toEqual(null)
  })

  scenario('authz', "an admin cannot update a member's trip", async (s) => {
    signInAs(s.user.adminA)

    await expect(
      updateTrip({ id: s.trip.draftA1.id, input: { name: 'Changed' } })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', "an admin cannot delete a member's trip", async (s) => {
    signInAs(s.user.adminA)

    await expect(deleteTrip({ id: s.trip.draftA1.id })).rejects.toThrow(
      ForbiddenError
    )

    signInAs(s.user.memberA1)
    expect(await trip({ id: s.trip.draftA1.id })).not.toEqual(null)
  })

  scenario('authz', 'the owner cannot delete a trip whose money was received', async (s) => {
    await db.trip.update({
      where: { id: s.trip.pendingA1.id },
      data: { reimbursementStatus: 'RECEIVED' },
    })
    signInAs(s.user.memberA1)

    await expect(deleteTrip({ id: s.trip.pendingA1.id })).rejects.toThrow(
      'Cannot modify a trip that is received'
    )
  })

  scenario('authz', 'the owner can change a rejected trip', async (s) => {
    await db.trip.update({
      where: { id: s.trip.pendingA1.id },
      data: { reimbursementStatus: 'REJECTED' },
    })
    signInAs(s.user.memberA1)

    const result = await updateTrip({
      id: s.trip.pendingA1.id,
      input: { name: 'Fixed' },
    })

    expect(result.name).toEqual('Fixed')
  })

  scenario('authz', "an admin cannot share a member's trip", async (s) => {
    signInAs(s.user.adminA)

    await expect(
      createShareLink({ tripId: s.trip.draftA1.id })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', "an admin cannot revoke a member's share link", async (s) => {
    signInAs(s.user.memberA1)
    await createShareLink({ tripId: s.trip.draftA1.id })

    signInAs(s.user.adminA)
    await expect(
      revokeShareLink({ tripId: s.trip.draftA1.id })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'my recent trips show only my own trips', async (s) => {
    signInAs(s.user.memberA2)

    expect(await tripsByUser({})).toEqual([])
    expect(await topTripsByUser()).toEqual([])
  })

  scenario('authz', 'a pending user cannot see recent trips', async (s) => {
    signInAs(s.user.pendingA)

    await expect(async () => tripsByUser({})).rejects.toThrow(
      'Your membership is not active'
    )
    await expect(async () => topTripsByUser()).rejects.toThrow(
      'Your membership is not active'
    )
  })

  scenario('authz', 'switching organizations changes which trips an admin sees', async (s) => {
    signInAs(s.user.multi)
    await expect(trip({ id: s.trip.draftA1.id })).rejects.toThrow(ForbiddenError)

    await switchOrganization({ organizationId: s.organization.B.id })
    mockCurrentUser(await seenAs('clerk_multi'))

    expect((await trip({ id: s.trip.draftB.id })).id).toEqual(s.trip.draftB.id)
    await expect(trip({ id: s.trip.draftA1.id })).rejects.toThrow(ForbiddenError)
  })

  // <slices>
})
