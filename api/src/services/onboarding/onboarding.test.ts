import { clerkClient } from '@clerk/express'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'

import {
  withoutPromiseTypes,
  seenAs,
  signInAs,
} from '../../lib/authz.testHelpers'
import { organizations } from '../organizations/organizations'
import { approveJoinRequest, user } from '../users/users'

import {
  cancelJoinRequest,
  myMemberships,
  createMyOrganization,
  requestToJoinOrganization,
  switchOrganization,
} from './onboarding'

jest.mock('@clerk/express', () => ({
  clerkClient: {
    users: {
      getUser: jest.fn(async (id: string) => ({
        id,
        username: null,
        firstName: 'Nora',
        lastName: 'New',
        primaryEmailAddressId: 'email_1',
        emailAddresses: [
          { id: 'email_0', emailAddress: 'old@example.com' },
          { id: 'email_1', emailAddress: 'nora@example.com' },
        ],
      })),
    },
  },
}))

// A Clerk user who has never onboarded: no User row yet
const signInNew = () =>
  mockCurrentUser({
    id: 'clerk_new',
    dbUserId: null,
    organizationId: null,
    role: null,
    isSuperuser: false,
    status: null,
    roles: [],
  })

const newOrg = { regnr: '100000009', name: 'New Org' }

describe('access', () => {
  scenario(
    'authz',
    'a new user can create an organization and becomes its active admin',
    async () => {
      signInNew()

      await createMyOrganization({ input: newOrg })

      expect((await seenAs('clerk_new')).roles).toEqual(['admin'])
    }
  )

  scenario(
    'authz',
    "the new user's name and email come from Clerk, not the browser",
    async () => {
      signInNew()
      await createMyOrganization({ input: newOrg })

      const me = await seenAs('clerk_new')
      mockCurrentUser(me)
      const result = await user({ id: me.dbUserId })

      expect([result.email, result.firstName, result.lastName]).toEqual([
        'nora@example.com',
        'Nora',
        'New',
      ])
    }
  )

  scenario('authz', 'a new user can ask to join an organization', async (s) => {
    signInNew()

    await requestToJoinOrganization({ organizationId: s.organization.A.id })

    const [result] = withoutPromiseTypes(await myMemberships())
    expect([result.status, result.role, result.organization.name]).toEqual([
      'PENDING',
      null,
      'Org A',
    ])
  })

  scenario('authz', 'a user waiting to join has no roles', async (s) => {
    signInNew()

    await requestToJoinOrganization({ organizationId: s.organization.A.id })

    expect((await seenAs('clerk_new')).roles).toEqual([])
  })

  scenario(
    'authz',
    'an active member can ask to join another organization and keeps working in their current one',
    async (s) => {
      signInAs(s.user.memberA1)

      await requestToJoinOrganization({ organizationId: s.organization.B.id })

      expect(await seenAs('clerk_memberA1')).toMatchObject({
        organizationId: s.organization.A.id,
        roles: ['member'],
      })
      expect(
        withoutPromiseTypes(await myMemberships()).map((m) => [
          m.organization.name,
          m.status,
        ])
      ).toEqual([
        ['Org A', 'ACTIVE'],
        ['Org B', 'PENDING'],
      ])
    }
  )

  scenario(
    'authz',
    'a deactivated user cannot ask to join again',
    async (s) => {
      signInAs(s.user.inactiveA)

      await expect(
        requestToJoinOrganization({ organizationId: s.organization.A.id })
      ).rejects.toThrow(ForbiddenError)
    }
  )

  scenario(
    'authz',
    'a user waiting to join can cancel and then join another organization',
    async (s) => {
      signInNew()
      await requestToJoinOrganization({ organizationId: s.organization.A.id })

      await cancelJoinRequest({ organizationId: s.organization.A.id })
      await requestToJoinOrganization({ organizationId: s.organization.B.id })

      expect(
        withoutPromiseTypes(await myMemberships()).map(
          (m) => m.organization.name
        )
      ).toEqual(['Org B'])
    }
  )

  scenario(
    'authz',
    'a deactivated user cannot cancel their way back into onboarding',
    async (s) => {
      signInAs(s.user.inactiveA)

      await expect(
        cancelJoinRequest({ organizationId: s.organization.A.id })
      ).rejects.toThrow(ForbiddenError)
      expect(
        withoutPromiseTypes(await myMemberships()).map((m) => m.status)
      ).toEqual(['INACTIVE'])
    }
  )

  scenario(
    'authz',
    'if creating the organization fails, no user is created',
    async () => {
      signInNew()

      await expect(
        createMyOrganization({ input: { regnr: '100000001', name: 'Dup' } })
      ).rejects.toThrow()

      expect(await myMemberships()).toEqual([])
    }
  )

  scenario(
    'authz',
    'if creating the user fails, no organization is created',
    async (s) => {
      signInNew()
      // The Clerk email is already used by another user row
      jest.mocked(clerkClient.users.getUser).mockResolvedValueOnce({
        username: null,
        primaryEmailAddressId: 'e',
        emailAddresses: [{ id: 'e', emailAddress: 'adminA@example.com' }],
      } as never)

      await expect(createMyOrganization({ input: newOrg })).rejects.toThrow()

      signInAs(s.user.superuser)
      expect(
        withoutPromiseTypes(await organizations())
          .map((o) => o.name)
          .sort()
      ).toEqual(['Org A', 'Org B'])
    }
  )

  scenario(
    'authz',
    'approving a join request makes the user an active member',
    async (s) => {
      signInNew()
      await requestToJoinOrganization({ organizationId: s.organization.A.id })
      const waiting = await seenAs('clerk_new')

      signInAs(s.user.adminA)
      await approveJoinRequest({ userId: waiting.dbUserId, role: 'MEMBER' })

      expect((await seenAs('clerk_new')).roles).toEqual(['member'])
    }
  )

  scenario(
    'authz',
    'an active member can create a second organization, which becomes active',
    async (s) => {
      signInAs(s.user.memberA1)

      const created = await createMyOrganization({ input: newOrg })

      expect(await seenAs('clerk_memberA1')).toMatchObject({
        organizationId: created.id,
        roles: ['admin'],
      })
    }
  )

  scenario(
    'authz',
    'a user cannot ask twice to join the same organization',
    async (s) => {
      signInNew()
      await requestToJoinOrganization({ organizationId: s.organization.A.id })

      await expect(
        requestToJoinOrganization({ organizationId: s.organization.A.id })
      ).rejects.toThrow(ForbiddenError)
    }
  )

  scenario(
    'authz',
    'a user can switch to an organization where they are an active member',
    async (s) => {
      signInAs(s.user.multi)

      await switchOrganization({ organizationId: s.organization.B.id })

      expect(await seenAs('clerk_multi')).toMatchObject({
        organizationId: s.organization.B.id,
        roles: ['admin'],
      })
    }
  )

  scenario(
    'authz',
    'a user cannot switch to an organization where they are waiting or not a member',
    async (s) => {
      signInAs(s.user.memberA1)
      await requestToJoinOrganization({ organizationId: s.organization.B.id })

      await expect(
        switchOrganization({ organizationId: s.organization.B.id })
      ).rejects.toThrow(ForbiddenError)
      signInAs(s.user.memberB)
      await expect(
        switchOrganization({ organizationId: s.organization.A.id })
      ).rejects.toThrow(ForbiddenError)
      expect((await seenAs('clerk_memberA1')).organizationId).toEqual(
        s.organization.A.id
      )
    }
  )

  scenario(
    'authz',
    "cancelling a join request leaves the user's other memberships alone",
    async (s) => {
      signInAs(s.user.memberA1)
      await requestToJoinOrganization({ organizationId: s.organization.B.id })

      await cancelJoinRequest({ organizationId: s.organization.B.id })

      expect(
        withoutPromiseTypes(await myMemberships()).map((m) => [
          m.organization.name,
          m.status,
        ])
      ).toEqual([['Org A', 'ACTIVE']])
      expect((await seenAs('clerk_memberA1')).roles).toEqual(['member'])
    }
  )

  scenario(
    'authz',
    'a user cannot join or switch to a deactivated organization',
    async (s) => {
      await db.organization.update({
        where: { id: s.organization.B.id },
        data: { status: 'INACTIVE' },
      })

      signInAs(s.user.memberA1)
      await expect(
        requestToJoinOrganization({ organizationId: s.organization.B.id })
      ).rejects.toThrow(ForbiddenError)
      signInAs(s.user.multi)
      await expect(
        switchOrganization({ organizationId: s.organization.B.id })
      ).rejects.toThrow(ForbiddenError)
    }
  )

  scenario(
    'authz',
    'a membership in a deactivated organization shows as inactive',
    async (s) => {
      await db.organization.update({
        where: { id: s.organization.B.id },
        data: { status: 'INACTIVE' },
      })
      signInAs(s.user.multi)

      expect(
        withoutPromiseTypes(await myMemberships()).map((m) => [
          m.organization.name,
          m.status,
        ])
      ).toEqual([
        ['Org A', 'ACTIVE'],
        ['Org B', 'INACTIVE'],
      ])
    }
  )

  scenario(
    'authz',
    'a waiting request to a deactivated organization does not count as waiting',
    async (s) => {
      signInNew()
      await requestToJoinOrganization({ organizationId: s.organization.B.id })
      await db.organization.update({
        where: { id: s.organization.B.id },
        data: { status: 'INACTIVE' },
      })

      expect((await seenAs('clerk_new')).status).toEqual(null)
    }
  )

  // <slices>
})
