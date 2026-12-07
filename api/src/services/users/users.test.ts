import { clerkClient } from '@clerk/express'
import type { User } from '@prisma/client'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { getCurrentUser } from 'src/lib/auth'
import { db } from 'src/lib/db'

import { signInAs } from '../../lib/authz.testHelpers'

import {
  users,
  user,
  createUser,
  updateUser,
  deleteUser,
  updateUserRole,
  updateUserStatus,
  usersByOrganization,
} from './users'
import type { StandardScenario } from './users.scenarios'

// Generated boilerplate tests do not account for all circumstances
// and can fail without adjustments, e.g. Float.
//           Please refer to the RedwoodJS Testing Docs:
//       https://redwoodjs.com/docs/testing#testing-services
// https://redwoodjs.com/docs/testing#jest-expect-type-considerations

jest.mock('@clerk/express', () => ({
  clerkClient: { users: { updateUser: jest.fn() } },
}))

// A user who has a database row but no role yet
const freshUser = async (key: string, organizationId: number) => {
  const created = await db.user.create({
    data: {
      clerkId: `clerk_${key}`,
      username: key,
      email: `${key}@example.com`,
      organizationId,
    },
  })
  signInAs(created)
  return created
}

const newOrganization = () =>
  db.organization.create({ data: { regnr: '100000009', name: 'New Org' } })

describe('users', () => {
  scenario('returns all users', async (scenario: StandardScenario) => {
    const result = await users()

    expect(result.length).toEqual(Object.keys(scenario.user).length)
  })

  scenario('returns a single user', async (scenario: StandardScenario) => {
    mockCurrentUser({ dbUserId: scenario.user.one.id })

    const result = await user({ id: scenario.user.one.id })

    expect(result).toEqual(scenario.user.one)
  })

  scenario('creates a user', async (scenario: StandardScenario) => {
    mockCurrentUser({ id: 'clerk_created' })

    const result = await createUser({
      input: {
        username: 'String1853756',
        email: 'String4295697',
        organizationId: scenario.user.two.organizationId,
      },
    })

    expect(result.username).toEqual('String1853756')
    expect(result.email).toEqual('String4295697')
    expect(result.organizationId).toEqual(scenario.user.two.organizationId)
  })

  scenario('updates a user', async (scenario: StandardScenario) => {
    mockCurrentUser({ dbUserId: scenario.user.one.id })
    const original = (await user({ id: scenario.user.one.id })) as User
    const result = await updateUser({
      id: original.id,
      input: { username: 'String47419342' },
    })

    expect(result.username).toEqual('String47419342')
  })

  scenario('deletes a user', async (scenario: StandardScenario) => {
    mockCurrentUser({ roles: ['superuser'] })
    const original = (await deleteUser({ id: scenario.user.one.id })) as User
    const result = await user({ id: original.id })

    expect(result).toEqual(null)
  })
})

describe('access', () => {
  scenario('authz', "a user cannot set another user's role", async (s) => {
    signInAs(s.user.memberA2)

    await expect(
      updateUserRole({
        id: s.user.memberA1.clerkId,
        role: 'member',
        organizationId: s.organization.A.id,
      })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'a user who already has a role cannot change it', async (s) => {
    signInAs(s.user.memberA1, ['member'])

    await expect(
      updateUserRole({
        id: s.user.memberA1.clerkId,
        role: 'admin',
        organizationId: s.organization.A.id,
      })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'superuser cannot be granted through onboarding', async (s) => {
    const fresh = await freshUser('fresh', s.organization.A.id)

    await expect(
      updateUserRole({
        id: fresh.clerkId,
        role: 'superuser',
        organizationId: s.organization.A.id,
      })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'a user cannot become admin of an organization that has other users', async (s) => {
    const fresh = await freshUser('fresh', s.organization.A.id)

    await expect(
      updateUserRole({
        id: fresh.clerkId,
        role: 'admin',
        organizationId: s.organization.A.id,
      })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'a user cannot take a role in an organization they are not in', async (s) => {
    const fresh = await freshUser('fresh', s.organization.A.id)

    await expect(
      updateUserRole({
        id: fresh.clerkId,
        role: 'member',
        organizationId: s.organization.B.id,
      })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'the creator of a new organization becomes its admin', async () => {
    const org = await newOrganization()
    const creator = await freshUser('creator', org.id)

    const result = await updateUserRole({
      id: creator.clerkId,
      role: 'admin',
      organizationId: org.id,
    })

    expect(result.id).toEqual(creator.id)
    expect(clerkClient.users.updateUser).toHaveBeenCalledWith('clerk_creator', {
      publicMetadata: { roles: 'admin', organizationId: org.id },
    })
  })

  scenario('authz', 'the creator of a new organization is active', async () => {
    const org = await newOrganization()
    const creator = await freshUser('creator', org.id)

    await updateUserRole({
      id: creator.clerkId,
      role: 'admin',
      organizationId: org.id,
    })

    const signedIn = await getCurrentUser(
      { id: 'clerk_creator' },
      { token: '', type: 'clerk' },
      {} as never
    )
    expect(signedIn.status).toEqual('ACTIVE')
  })

  scenario('authz', "a member cannot update another member's profile", async (s) => {
    signInAs(s.user.memberA2, ['member'])

    await expect(
      updateUser({ id: s.user.memberA1.id, input: { firstName: 'Hacked' } })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'a member cannot change their own bank details through updateUser', async (s) => {
    signInAs(s.user.memberA1, ['member'])

    await updateUser({ id: s.user.memberA1.id, input: { iban: 'X' } })

    const result = await user({ id: s.user.memberA1.id })
    expect(result.iban).toEqual('IBAN-memberA1')
  })

  scenario('authz', 'a member can update their own address', async (s) => {
    signInAs(s.user.memberA1, ['member'])

    const result = await updateUser({
      id: s.user.memberA1.id,
      input: { homeAddress: 'New Street 1' },
    })

    expect(result.homeAddress).toEqual('New Street 1')
  })

  scenario('authz', "a member cannot read another member's profile", async (s) => {
    signInAs(s.user.memberA2, ['member'])

    await expect(
      user({ id: s.user.memberA1.id })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', "an admin can read a member's profile in their organization", async (s) => {
    signInAs(s.user.adminA, ['admin'])

    const result = await user({ id: s.user.memberA1.id })

    expect(result.email).toEqual('memberA1@example.com')
  })

  scenario('authz', 'a new user record always belongs to the signed-in Clerk user', async (s) => {
    mockCurrentUser({ id: 'clerk_new', roles: [] })

    const result = await createUser({
      input: {
        clerkId: 'someone_else',
        username: 'new',
        email: 'new@example.com',
        status: 'INACTIVE',
        organizationId: s.organization.A.id,
      },
    })

    expect(result.clerkId).toEqual('clerk_new')
  })

  scenario('authz', 'a new user record waits for approval', async (s) => {
    mockCurrentUser({ id: 'clerk_new', roles: [] })

    const result = await createUser({
      input: {
        username: 'new',
        email: 'new@example.com',
        status: 'ACTIVE',
        organizationId: s.organization.A.id,
      },
    })

    expect(result.status).toEqual('PENDING')
  })

  scenario('authz', 'an admin cannot activate a user in another organization', async (s) => {
    signInAs(s.user.adminB, ['admin'])

    await expect(
      updateUserStatus({ id: s.user.pendingA.id })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'an admin can activate a pending user in their organization', async (s) => {
    signInAs(s.user.adminA, ['admin'])

    const result = await updateUserStatus({ id: s.user.pendingA.id })

    expect(result.status).toEqual('ACTIVE')
  })

  scenario('authz', 'an admin cannot delete a user in another organization', async (s) => {
    signInAs(s.user.adminB, ['admin'])

    await expect(
      deleteUser({ id: s.user.memberA1.id })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', "an admin cannot list another organization's users", async (s) => {
    signInAs(s.user.adminB, ['admin'])

    expect(() =>
      usersByOrganization({ organizationId: s.organization.A.id })
    ).toThrow(ForbiddenError)
  })

  scenario('authz', "a superuser can list any organization's users", async (s) => {
    signInAs(s.user.superuser, ['member', 'superuser'])

    const result = await usersByOrganization({
      organizationId: s.organization.A.id,
    })

    expect(result.map((u) => u.username).sort()).toEqual([
      'adminA',
      'memberA1',
      'memberA2',
      'pendingA',
    ])
  })

  scenario('authz', 'the creator of a new organization is stored as ADMIN', async (s) => {
    const org = await newOrganization()
    const creator = await freshUser('creator', org.id)

    await updateUserRole({
      id: creator.clerkId,
      role: 'admin',
      organizationId: org.id,
    })

    signInAs(s.user.superuser, ['member', 'superuser'])
    const result = await user({ id: creator.id })
    // role is not in the GraphQL type until Phase 3
    expect((result as { role?: string }).role).toEqual('ADMIN')
  })

  scenario('authz', 'joining as a member stores a MEMBER role request', async (s) => {
    const fresh = await freshUser('fresh', s.organization.A.id)

    await updateUserRole({
      id: fresh.clerkId,
      role: 'member',
      organizationId: s.organization.A.id,
    })

    signInAs(s.user.superuser, ['member', 'superuser'])
    const result = await user({ id: fresh.id })
    // role is not in the GraphQL type until Phase 3
    expect((result as { role?: string }).role).toEqual('MEMBER')
    expect(result.status).toEqual('PENDING')
  })

  scenario('authz', 'approving a pending user makes them active', async (s) => {
    signInAs(s.user.adminA, ['admin'])

    await updateUserStatus({ id: s.user.pendingA.id })

    const result = await user({ id: s.user.pendingA.id })
    expect(result.status).toEqual('ACTIVE')
  })

  // <slices>
})
