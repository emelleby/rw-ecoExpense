import type { Trip } from '@prisma/client'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'

import { signInAs } from '../../lib/authz.testHelpers'

import {
  trips,
  trip,
  createTrip,
  updateTrip,
  deleteTrip,
  createShareLink,
  revokeShareLink,
  updateReimbursementStatus,
  sharedTripReport,
} from './trips'
import type { StandardScenario } from './trips.scenarios'

// Generated boilerplate tests do not account for all circumstances
// and can fail without adjustments, e.g. Float.
//           Please refer to the RedwoodJS Testing Docs:
//       https://redwoodjs.com/docs/testing#testing-services
// https://redwoodjs.com/docs/testing#jest-expect-type-considerations

describe('trips', () => {
  scenario('returns all trips', async (scenario: StandardScenario) => {
    mockCurrentUser({ dbUserId: scenario.trip.one.userId })

    const result = await trips()

    expect(result.map((t) => t.id)).toEqual([scenario.trip.one.id])
  })

  scenario('returns a single trip', async (scenario: StandardScenario) => {
    mockCurrentUser({ dbUserId: scenario.trip.one.userId })

    const result = await trip({ id: scenario.trip.one.id })

    expect(result).toEqual(scenario.trip.one)
  })

  scenario('creates a trip', async (scenario: StandardScenario) => {
    mockCurrentUser({ dbUserId: scenario.trip.two.userId })

    const result = await createTrip({
      input: {
        name: 'String',
        startDate: '2024-11-19T23:29:58.047Z',
        endDate: '2024-11-19T23:29:58.047Z',
        userId: scenario.trip.two.userId,
        projectId: scenario.trip.two.projectId,
      },
    })

    expect(result.name).toEqual('String')
    expect(result.startDate).toEqual(new Date('2024-11-19T23:29:58.047Z'))
    expect(result.endDate).toEqual(new Date('2024-11-19T23:29:58.047Z'))
    expect(result.userId).toEqual(scenario.trip.two.userId)
  })

  scenario('updates a trip', async (scenario: StandardScenario) => {
    mockCurrentUser({ dbUserId: scenario.trip.one.userId })

    const original = (await trip({ id: scenario.trip.one.id })) as Trip
    const result = await updateTrip({
      id: original.id,
      input: { name: 'String2' },
    })

    expect(result.name).toEqual('String2')
  })

  scenario('updates trip isPrivate', async (scenario: StandardScenario) => {
    mockCurrentUser({ dbUserId: scenario.trip.one.userId })

    const result = await updateTrip({
      id: scenario.trip.one.id,
      input: { isPrivate: true },
    })

    expect(result.isPrivate).toEqual(true)

    mockCurrentUser({ dbUserId: scenario.trip.one.userId })

    const persisted = (await trip({ id: scenario.trip.one.id })) as Trip
    expect(persisted.isPrivate).toEqual(true)

    await updateTrip({
      id: scenario.trip.one.id,
      input: { isPrivate: false },
    })

    const toggledBack = (await trip({ id: scenario.trip.one.id })) as Trip
    expect(toggledBack.isPrivate).toEqual(false)
  })

  scenario('deletes a trip', async (scenario: StandardScenario) => {
    mockCurrentUser({ dbUserId: scenario.trip.one.userId })

    const original = (await deleteTrip({ id: scenario.trip.one.id })) as Trip
    const result = await trip({ id: original.id })

    expect(result).toEqual(null)
  })

  scenario('creates a share link', async (scenario: StandardScenario) => {
    mockCurrentUser({ dbUserId: scenario.trip.one.userId })

    const result = await createShareLink({ tripId: scenario.trip.one.id })

    expect(typeof result.shareToken).toEqual('string')
    expect(result.shareToken?.length).toBeGreaterThan(0)

    const persisted = (await trip({ id: scenario.trip.one.id })) as Trip
    expect(persisted.shareToken).toEqual(result.shareToken)
  })

  scenario(
    "throws when creating a share link for another user's trip",
    async (scenario: StandardScenario) => {
      mockCurrentUser({ dbUserId: scenario.trip.two.userId })

      await expect(
        createShareLink({ tripId: scenario.trip.one.id })
      ).rejects.toThrow(ForbiddenError)
    }
  )

  scenario('revokes a share link', async (scenario: StandardScenario) => {
    mockCurrentUser({ dbUserId: scenario.trip.three.userId })

    const result = await revokeShareLink({ tripId: scenario.trip.three.id })

    expect(result.shareToken).toEqual(null)

    const persisted = (await trip({ id: scenario.trip.three.id })) as Trip
    expect(persisted.shareToken).toEqual(null)
  })

  scenario(
    "throws when revoking another user's share link",
    async (scenario: StandardScenario) => {
      mockCurrentUser({ dbUserId: scenario.trip.two.userId })

      await expect(
        revokeShareLink({ tripId: scenario.trip.three.id })
      ).rejects.toThrow(ForbiddenError)
    }
  )

  scenario(
    'clears shareToken when trip is marked reimbursed',
    async (scenario: StandardScenario) => {
      mockCurrentUser({ dbUserId: scenario.trip.three.userId })

      const pending = await updateReimbursementStatus({
        id: scenario.trip.three.id,
        reimbursementStatus: 'PENDING',
      })

      expect(pending).toEqual(true)

      const afterPending = (await trip({
        id: scenario.trip.three.id,
      })) as Trip
      expect(afterPending.shareToken).toEqual('pre-existing-share-token')

      const owner = await db.user.findUnique({
        where: { id: scenario.trip.three.userId },
      })
      mockCurrentUser({
        organizationId: owner.organizationId,
        roles: ['admin'],
      })
      const reimbursed = await updateReimbursementStatus({
        id: scenario.trip.three.id,
        reimbursementStatus: 'REIMBURSED',
      })

      expect(reimbursed).toEqual(true)

      mockCurrentUser({ dbUserId: scenario.trip.three.userId })
      const afterReimbursed = (await trip({
        id: scenario.trip.three.id,
      })) as Trip
      expect(afterReimbursed.reimbursementStatus).toEqual('REIMBURSED')
      expect(afterReimbursed.shareToken).toEqual(null)
    }
  )

  scenario('returns a trip by share token', async (scenario: StandardScenario) => {
    const result = await sharedTripReport({
      token: scenario.trip.three.shareToken as string,
    })

    expect(result).toEqual(scenario.trip.three)
  })

  scenario('returns null for an unknown share token', async () => {
    expect(await sharedTripReport({ token: 'no-such-token' })).toEqual(null)
  })
})

describe('access', () => {
  scenario('authz', "a member cannot update another member's trip", async (s) => {
    signInAs(s.user.memberA2, ['member'])

    await expect(
      updateTrip({ id: s.trip.draftA1.id, input: { name: 'Hacked' } })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', "a member cannot delete another member's trip", async (s) => {
    signInAs(s.user.memberA2, ['member'])

    await expect(
      deleteTrip({ id: s.trip.draftB.id })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', "a member cannot share another member's trip", async (s) => {
    signInAs(s.user.memberA2, ['member'])

    await expect(
      createShareLink({ tripId: s.trip.draftA1.id })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'a new trip always belongs to the signed-in user', async (s) => {
    signInAs(s.user.memberA1, ['member'])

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
    signInAs(s.user.memberA1, ['member'])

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
    signInAs(s.user.memberA1, ['member'])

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
    signInAs(s.user.memberA2, ['member'])

    expect(await trips()).toEqual([])
  })

  scenario('authz', 'a member cannot approve their own reimbursement request', async (s) => {
    signInAs(s.user.memberA1, ['member'])

    await expect(
      updateReimbursementStatus({
        id: s.trip.pendingA1.id,
        reimbursementStatus: 'REIMBURSED',
      })
    ).rejects.toThrow(ForbiddenError)

    signInAs(s.user.memberA1, ['member'])
    const unchanged = await trip({ id: s.trip.pendingA1.id })
    expect(unchanged.reimbursementStatus).toEqual('PENDING')
  })

  scenario('authz', 'a member can submit and withdraw their own request', async (s) => {
    signInAs(s.user.memberA1, ['member'])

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
    signInAs(s.user.memberA2, ['member'])

    await expect(
      updateReimbursementStatus({
        id: s.trip.pendingA1.id,
        reimbursementStatus: 'NOT_REQUESTED',
      })
    ).rejects.toThrow(ForbiddenError)

    signInAs(s.user.memberA1, ['member'])
    const unchanged = await trip({ id: s.trip.pendingA1.id })
    expect(unchanged.reimbursementStatus).toEqual('PENDING')
  })

  scenario('authz', 'an admin can mark a pending request in their organization as reimbursed', async (s) => {
    signInAs(s.user.adminA, ['admin'])

    await updateReimbursementStatus({
        id: s.trip.pendingA1.id,
        reimbursementStatus: 'REIMBURSED',
      })

    signInAs(s.user.memberA1, ['member'])
    const result = await trip({ id: s.trip.pendingA1.id })
    expect(result.reimbursementStatus).toEqual('REIMBURSED')
  })

  scenario('authz', 'an admin cannot mark a request in another organization as reimbursed', async (s) => {
    signInAs(s.user.adminB, ['admin'])

    await expect(
      updateReimbursementStatus({
        id: s.trip.pendingA1.id,
        reimbursementStatus: 'REIMBURSED',
      })
    ).rejects.toThrow(ForbiddenError)

    signInAs(s.user.memberA1, ['member'])
    const unchanged = await trip({ id: s.trip.pendingA1.id })
    expect(unchanged.reimbursementStatus).toEqual('PENDING')
  })

  scenario('authz', 'a request can only move along the allowed steps', async (s) => {
    signInAs(s.user.memberA1, ['member'])

    await expect(
      updateReimbursementStatus({
        id: s.trip.draftA1.id,
        reimbursementStatus: 'RECEIVED',
      })
    ).rejects.toThrow(ForbiddenError)

    signInAs(s.user.adminA, ['admin'])
    await expect(
      updateReimbursementStatus({
        id: s.trip.draftA1.id,
        reimbursementStatus: 'REIMBURSED',
      })
    ).rejects.toThrow(ForbiddenError)

    signInAs(s.user.memberA1, ['member'])
    const unchanged = await trip({ id: s.trip.draftA1.id })
    expect(unchanged.reimbursementStatus).toEqual('NOT_REQUESTED')
  })

  // <slices>
})
