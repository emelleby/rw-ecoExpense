import type { User } from '@prisma/client'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'

import { seenAs, signInAs } from '../../lib/authz.testHelpers'
import {
  myMemberships,
  requestToJoinOrganization,
  switchOrganization,
} from '../onboarding/onboarding'

import {
  users,
  user,
  updateUser,
  deleteUser,
  updateUserStatus,
  usersByOrganization,
  User as UserFields,
} from './users'
import type { StandardScenario } from './users.scenarios'

// Generated boilerplate tests do not account for all circumstances
// and can fail without adjustments, e.g. Float.
//           Please refer to the RedwoodJS Testing Docs:
//       https://redwoodjs.com/docs/testing#testing-services
// https://redwoodjs.com/docs/testing#jest-expect-type-considerations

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
  scenario('authz', "a member cannot update another member's profile", async (s) => {
    signInAs(s.user.memberA2)

    await expect(
      updateUser({ id: s.user.memberA1.id, input: { firstName: 'Hacked' } })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'a member cannot change their own bank details through updateUser', async (s) => {
    signInAs(s.user.memberA1)

    await updateUser({ id: s.user.memberA1.id, input: { iban: 'X' } })

    const result = await user({ id: s.user.memberA1.id })
    expect(result.iban).toEqual('IBAN-memberA1')
  })

  scenario('authz', 'a member can update their own address', async (s) => {
    signInAs(s.user.memberA1)

    const result = await updateUser({
      id: s.user.memberA1.id,
      input: { homeAddress: 'New Street 1' },
    })

    expect(result.homeAddress).toEqual('New Street 1')
  })

  scenario('authz', "a member cannot read another member's profile", async (s) => {
    signInAs(s.user.memberA2)

    await expect(
      user({ id: s.user.memberA1.id })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', "an admin can read a member's profile in their organization", async (s) => {
    signInAs(s.user.adminA)

    const result = await user({ id: s.user.memberA1.id })

    expect(result.email).toEqual('memberA1@example.com')
  })

  scenario('authz', 'an admin cannot activate a user in another organization', async (s) => {
    signInAs(s.user.adminB)

    await expect(
      updateUserStatus({ id: s.user.pendingA.id })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'an admin can activate a pending user in their organization', async (s) => {
    signInAs(s.user.adminA)

    await updateUserStatus({ id: s.user.pendingA.id })

    expect((await seenAs('clerk_pendingA')).status).toEqual('ACTIVE')
  })

  scenario('authz', 'an admin cannot delete a user in another organization', async (s) => {
    signInAs(s.user.adminB)

    await expect(
      deleteUser({ id: s.user.memberA1.id })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', "an admin cannot list another organization's users", async (s) => {
    signInAs(s.user.adminB)

    expect(() =>
      usersByOrganization({ organizationId: s.organization.A.id })
    ).toThrow(ForbiddenError)
  })

  scenario('authz', "a superuser can list any organization's users", async (s) => {
    signInAs(s.user.superuser)

    const result = await usersByOrganization({
      organizationId: s.organization.A.id,
    })

    expect(result.map((u) => u.username).sort()).toEqual([
      'adminA',
      'inactiveA',
      'memberA1',
      'memberA2',
      'multi',
      'pendingA',
    ])
  })

  scenario('authz', 'approving a pending user makes them active', async (s) => {
    signInAs(s.user.adminA)

    await updateUserStatus({ id: s.user.pendingA.id })

    expect((await seenAs('clerk_pendingA')).roles).toEqual(['member'])
  })

  scenario('authz', 'a user is admin in one organization and only a member in another', async (s) => {
    signInAs(s.user.memberA2)
    await requestToJoinOrganization({ organizationId: s.organization.B.id })

    signInAs(s.user.multi)
    await expect(updateUserStatus({ id: s.user.memberA2.id })).rejects.toThrow(ForbiddenError)

    await switchOrganization({ organizationId: s.organization.B.id })
    mockCurrentUser(await seenAs('clerk_multi'))
    await updateUserStatus({ id: s.user.memberA2.id })

    signInAs(s.user.memberA2)
    expect((await myMemberships()).map((m) => [m.organization.name, m.status])).toEqual([
      ['Org A', 'ACTIVE'],
      ['Org B', 'ACTIVE'],
    ])
  })

  scenario('authz', 'approving a join request makes it the active organization only if the user had none', async (s) => {
    // Had none: pendingA waits for A and has no active organization
    signInAs(s.user.adminA)
    await updateUserStatus({ id: s.user.pendingA.id })
    expect((await seenAs('clerk_pendingA')).organizationId).toEqual(s.organization.A.id)

    // Had one: memberB works in B and asks to join A
    signInAs(s.user.memberB)
    await requestToJoinOrganization({ organizationId: s.organization.A.id })
    signInAs(s.user.adminA)
    await updateUserStatus({ id: s.user.memberB.id })
    expect((await seenAs('clerk_memberB')).organizationId).toEqual(s.organization.B.id)
  })

  scenario('authz', 'an admin removing a user leaves their other memberships alone', async (s) => {
    signInAs(s.user.adminA)

    await deleteUser({ id: s.user.multi.id })

    expect(await seenAs('clerk_multi')).toMatchObject({
      organizationId: s.organization.B.id,
      roles: ['admin'],
    })
  })

  scenario('authz', 'a superuser sees the status of users in any organization', async (s) => {
    signInAs(s.user.superuser) // working in B

    const listed = await usersByOrganization({ organizationId: s.organization.A.id })
    const root = listed.find((u) => u.username === 'pendingA')
    const status = UserFields.status as (a: unknown, o: unknown) => unknown

    expect(await status({}, { root })).toEqual('PENDING')
  })

  scenario('authz', 'a superuser can approve a join request in any organization', async (s) => {
    signInAs(s.user.superuser) // working in B

    await updateUserStatus({ id: s.user.pendingA.id, organizationId: s.organization.A.id })

    expect((await seenAs('clerk_pendingA')).roles).toEqual(['member'])
  })

  scenario('authz', 'an admin cannot approve a join request in another organization by naming it', async (s) => {
    signInAs(s.user.adminB)

    await expect(
      updateUserStatus({ id: s.user.pendingA.id, organizationId: s.organization.A.id })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'an admin cannot see the bank details of someone who only asked to join', async (s) => {
    signInAs(s.user.adminA)
    const iban = UserFields.iban as (a: unknown, o: unknown) => unknown

    expect(await iban({}, { root: s.user.pendingA })).toEqual(null)
  })

  scenario('authz', 'an admin cannot change the profile of someone who only asked to join', async (s) => {
    signInAs(s.user.adminA)

    await expect(
      updateUser({ id: s.user.pendingA.id, input: { email: 'taken@example.com' } })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'approving a join request does not move a user whose fallback organization is usable', async (s) => {
    // memberB has no stored active organization, so works in B by fallback
    await db.user.update({ where: { id: s.user.memberB.id }, data: { activeOrganizationId: null } })
    signInAs(s.user.memberB)
    await requestToJoinOrganization({ organizationId: s.organization.A.id })

    signInAs(s.user.adminA)
    await updateUserStatus({ id: s.user.memberB.id })

    expect((await seenAs('clerk_memberB')).organizationId).toEqual(s.organization.B.id)
  })

  // <slices>
})

describe('relations', () => {
  const field = (name: string, root: unknown) =>
    (UserFields[name] as (a: unknown, o: unknown) => unknown)({}, { root })

  scenario('authz', "a member cannot see another member's IBAN", async (s) => {
    signInAs(s.user.memberA2)

    expect(await field('iban', s.user.memberA1)).toEqual(null)
  })

  scenario('authz', "an admin can see a member's IBAN in their organization", async (s) => {
    signInAs(s.user.adminA)

    expect(await field('iban', s.user.memberA1)).toEqual('IBAN-memberA1')
  })

  scenario('authz', 'an admin cannot see the IBAN of a user in another organization', async (s) => {
    signInAs(s.user.adminB)

    expect(await field('iban', s.user.memberA1)).toEqual(null)
  })

  scenario('authz', "a member cannot see another member's home address", async (s) => {
    signInAs(s.user.memberA2)

    expect(await field('homeAddress', s.user.memberA1)).toEqual(null)
  })

  scenario('authz', "a member cannot reach another member's trips through the user", async (s) => {
    signInAs(s.user.memberA2)

    expect(await field('trips', s.user.memberA1)).toEqual([])
  })

  scenario('authz', 'a member can see their own IBAN and trips', async (s) => {
    signInAs(s.user.memberA1)

    expect(await field('iban', s.user.memberA1)).toEqual('IBAN-memberA1')
    expect(
      ((await field('trips', s.user.memberA1)) as { id: number }[]).map((t) => t.id).sort()
    ).toEqual([s.trip.draftA1.id, s.trip.pendingA1.id].sort())
  })
})
