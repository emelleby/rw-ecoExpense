import { clerkClient } from '@clerk/express'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { getCurrentUser } from 'src/lib/auth'

import { signInAs } from '../../lib/authz.testHelpers'

import { organizations } from '../organizations/organizations'
import { updateUserStatus, user } from '../users/users'

import {
  cancelJoinRequest,
  myMembership,
  onboardCreateOrganization,
  requestToJoinOrganization,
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

const seenAs = (clerkId: string) =>
  getCurrentUser({ id: clerkId }, { token: '', type: 'clerk' }, {} as never)

const newOrg = { regnr: '100000009', name: 'New Org' }

describe('access', () => {
  scenario('authz', 'a new user can create an organization and becomes its active admin', async () => {
    signInNew()

    await onboardCreateOrganization({ input: newOrg })

    expect((await seenAs('clerk_new')).roles).toEqual(['admin'])
  })

  scenario('authz', "the new user's name and email come from Clerk, not the browser", async () => {
    signInNew()
    await onboardCreateOrganization({ input: newOrg })

    const me = await seenAs('clerk_new')
    mockCurrentUser(me)
    const result = await user({ id: me.dbUserId })

    expect([result.email, result.firstName, result.lastName]).toEqual([
      'nora@example.com',
      'Nora',
      'New',
    ])
  })

  scenario('authz', 'a new user can ask to join an organization', async (s) => {
    signInNew()

    await requestToJoinOrganization({ organizationId: s.organization.A.id })

    const result = await myMembership()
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

  scenario('authz', 'an active member cannot ask to join another organization (until Phase M)', async (s) => {
    signInAs(s.user.memberA1)

    await expect(
      requestToJoinOrganization({ organizationId: s.organization.B.id })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'an active member cannot create another organization (until Phase M)', async (s) => {
    signInAs(s.user.memberA1)

    await expect(
      onboardCreateOrganization({ input: newOrg })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'a user waiting to join cannot create an organization (until Phase M)', async (s) => {
    signInAs(s.user.pendingA)

    await expect(
      onboardCreateOrganization({ input: newOrg })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'a deactivated user cannot ask to join again', async (s) => {
    signInAs(s.user.inactiveA)

    await expect(
      requestToJoinOrganization({ organizationId: s.organization.A.id })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'a user waiting to join can cancel and then join another organization', async (s) => {
    signInNew()
    await requestToJoinOrganization({ organizationId: s.organization.A.id })

    await cancelJoinRequest()
    await requestToJoinOrganization({ organizationId: s.organization.B.id })

    expect((await myMembership()).organization.name).toEqual('Org B')
  })

  scenario('authz', 'a deactivated user cannot cancel their way back into onboarding', async (s) => {
    signInAs(s.user.inactiveA)

    await expect(cancelJoinRequest()).rejects.toThrow(ForbiddenError)
    expect((await seenAs('clerk_inactiveA')).status).toEqual('INACTIVE')
  })

  scenario('authz', 'if creating the organization fails, no user is created', async () => {
    signInNew()

    await expect(
      onboardCreateOrganization({ input: { regnr: '100000001', name: 'Dup' } })
    ).rejects.toThrow()

    expect(await myMembership()).toBeNull()
  })

  scenario('authz', 'if creating the user fails, no organization is created', async (s) => {
    signInNew()
    // The Clerk email is already used by another user row
    jest.mocked(clerkClient.users.getUser).mockResolvedValueOnce({
      username: null,
      primaryEmailAddressId: 'e',
      emailAddresses: [{ id: 'e', emailAddress: 'adminA@example.com' }],
    } as never)

    await expect(onboardCreateOrganization({ input: newOrg })).rejects.toThrow()

    signInAs(s.user.superuser)
    expect((await organizations()).map((o) => o.name).sort()).toEqual([
      'Org A',
      'Org B',
    ])
  })

  scenario('authz', 'approving a join request makes the user an active member', async (s) => {
    signInNew()
    await requestToJoinOrganization({ organizationId: s.organization.A.id })
    const waiting = await seenAs('clerk_new')

    signInAs(s.user.adminA)
    await updateUserStatus({ id: waiting.dbUserId })

    expect((await seenAs('clerk_new')).roles).toEqual(['member'])
  })

  // <slices>
})
