import type { User } from '@prisma/client'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import type { CurrentUser } from 'src/lib/auth'
import { db } from 'src/lib/db'

import {
  withoutPromiseTypes,
  seenAs,
  signInAs,
} from '../../lib/authz.testHelpers'
import { expenses } from '../expenses/expenses'
import {
  myMemberships,
  requestToJoinOrganization,
  switchOrganization,
} from '../onboarding/onboarding'

import {
  users,
  user,
  updateMyProfile,
  deleteUser,
  approveJoinRequest,
  rejectJoinRequest,
  setMemberRole,
  deactivateMember,
  reactivateMember,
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
    mockCurrentUser({ dbUserId: scenario.user.one.id } as CurrentUser)

    const result = await user({ id: scenario.user.one.id })

    expect(result).toEqual(scenario.user.one)
  })

  scenario('deletes a user', async (scenario: StandardScenario) => {
    mockCurrentUser({
      dbUserId: -1,
      status: 'ACTIVE',
      isSuperuser: true,
      roles: ['superuser'],
    } as CurrentUser)
    const original = (await deleteUser({ id: scenario.user.one.id })) as User
    const result = await user({ id: original.id })

    expect(result).toEqual(null)
  })
})

describe('access', () => {
  scenario('authz', 'a member can update their own address', async (s) => {
    signInAs(s.user.memberA1)

    const result = await updateMyProfile({
      input: { homeAddress: 'New Street 1' },
    })

    expect(result.homeAddress).toEqual('New Street 1')
  })

  scenario(
    'authz',
    'updateMyProfile cannot change bank details or status',
    async (s) => {
      signInAs(s.user.memberA1)

      await updateMyProfile({
        input: {
          firstName: 'Ann',
          iban: 'X',
          email: 'taken@example.com',
          status: 'INACTIVE',
          organizationId: s.organization.B.id,
          isSuperuser: true,
        } as never,
      })

      const result = await user({ id: s.user.memberA1.id })
      expect(result).toMatchObject({
        firstName: 'Ann',
        iban: 'IBAN-memberA1',
        email: 'memberA1@example.com',
        isSuperuser: false,
      })
      expect(await seenAs('clerk_memberA1')).toMatchObject({
        organizationId: s.organization.A.id,
        roles: ['member'],
      })
    }
  )

  scenario(
    'authz',
    "a member cannot read another member's profile",
    async (s) => {
      signInAs(s.user.memberA2)

      await expect(user({ id: s.user.memberA1.id })).rejects.toThrow(
        ForbiddenError
      )
    }
  )

  scenario(
    'authz',
    "an admin can read a member's profile in their organization",
    async (s) => {
      signInAs(s.user.adminA)

      const result = await user({ id: s.user.memberA1.id })

      expect(result.email).toEqual('memberA1@example.com')
    }
  )

  scenario('authz', 'an admin cannot delete users', async (s) => {
    signInAs(s.user.adminA)

    await expect(deleteUser({ id: s.user.memberA1.id })).rejects.toThrow(
      ForbiddenError
    )

    expect((await seenAs('clerk_memberA1')).roles).toEqual(['member'])
  })

  scenario(
    'authz',
    "an admin cannot list another organization's users",
    async (s) => {
      signInAs(s.user.adminB)

      expect(() =>
        usersByOrganization({ organizationId: s.organization.A.id })
      ).toThrow(ForbiddenError)
    }
  )

  scenario(
    'authz',
    "a superuser can list any organization's users",
    async (s) => {
      signInAs(s.user.superuser)

      const result = await usersByOrganization({
        organizationId: s.organization.A.id,
      })

      expect(
        withoutPromiseTypes(result)
          .map((u) => u.username)
          .sort()
      ).toEqual([
        'adminA',
        'inactiveA',
        'memberA1',
        'memberA2',
        'multi',
        'pendingA',
      ])
    }
  )

  // Join requests

  scenario(
    'authz',
    'an admin can approve a join request in their organization',
    async (s) => {
      signInAs(s.user.adminA)

      await approveJoinRequest({ userId: s.user.pendingA.id, role: 'MEMBER' })

      expect(await seenAs('clerk_pendingA')).toMatchObject({
        status: 'ACTIVE',
        roles: ['member'],
      })
    }
  )

  scenario(
    'authz',
    'an admin can approve a join request as an admin',
    async (s) => {
      signInAs(s.user.adminA)

      await approveJoinRequest({ userId: s.user.pendingA.id, role: 'ADMIN' })

      expect((await seenAs('clerk_pendingA')).roles).toEqual(['admin'])
    }
  )

  scenario(
    'authz',
    'an admin cannot approve a join request for another organization',
    async (s) => {
      signInAs(s.user.adminB)

      await expect(
        approveJoinRequest({ userId: s.user.pendingA.id, role: 'MEMBER' })
      ).rejects.toThrow(ForbiddenError)
      await expect(
        approveJoinRequest({
          userId: s.user.pendingA.id,
          role: 'MEMBER',
          organizationId: s.organization.A.id,
        })
      ).rejects.toThrow(ForbiddenError)

      expect((await seenAs('clerk_pendingA')).status).toEqual('PENDING')
    }
  )

  scenario('authz', 'a member cannot approve join requests', async (s) => {
    signInAs(s.user.memberA1)

    await expect(
      approveJoinRequest({ userId: s.user.pendingA.id, role: 'MEMBER' })
    ).rejects.toThrow(ForbiddenError)

    expect((await seenAs('clerk_pendingA')).status).toEqual('PENDING')
  })

  scenario(
    'authz',
    'approving cannot change the role of someone who is already a member',
    async (s) => {
      signInAs(s.user.adminA)

      await expect(
        approveJoinRequest({ userId: s.user.memberA1.id, role: 'ADMIN' })
      ).rejects.toThrow(ForbiddenError)
      await expect(
        approveJoinRequest({ userId: s.user.inactiveA.id, role: 'MEMBER' })
      ).rejects.toThrow(ForbiddenError)

      expect((await seenAs('clerk_memberA1')).roles).toEqual(['member'])
      expect((await seenAs('clerk_inactiveA')).roles).toEqual([])
    }
  )

  scenario('authz', 'an admin can reject a join request', async (s) => {
    signInAs(s.user.adminA)

    await rejectJoinRequest({ userId: s.user.pendingA.id })

    expect((await seenAs('clerk_pendingA')).status).toEqual(null)
    signInAs(s.user.pendingA)
    expect(await myMemberships()).toEqual([])
  })

  scenario(
    'authz',
    'only a join request can be rejected, not a membership',
    async (s) => {
      signInAs(s.user.adminA)

      await expect(
        rejectJoinRequest({ userId: s.user.memberA1.id })
      ).rejects.toThrow(ForbiddenError)

      expect((await seenAs('clerk_memberA1')).roles).toEqual(['member'])
    }
  )

  scenario('authz', 'a member cannot reject join requests', async (s) => {
    signInAs(s.user.memberA1)

    await expect(
      rejectJoinRequest({ userId: s.user.pendingA.id })
    ).rejects.toThrow(ForbiddenError)

    expect((await seenAs('clerk_pendingA')).status).toEqual('PENDING')
  })

  scenario(
    'authz',
    'a user is admin in one organization and only a member in another',
    async (s) => {
      signInAs(s.user.memberA2)
      await requestToJoinOrganization({ organizationId: s.organization.B.id })

      signInAs(s.user.multi)
      await expect(
        approveJoinRequest({ userId: s.user.memberA2.id, role: 'MEMBER' })
      ).rejects.toThrow(ForbiddenError)

      await switchOrganization({ organizationId: s.organization.B.id })
      mockCurrentUser(await seenAs('clerk_multi'))
      await approveJoinRequest({ userId: s.user.memberA2.id, role: 'MEMBER' })

      signInAs(s.user.memberA2)
      expect(
        withoutPromiseTypes(await myMemberships()).map((m) => [
          m.organization.name,
          m.status,
        ])
      ).toEqual([
        ['Org A', 'ACTIVE'],
        ['Org B', 'ACTIVE'],
      ])
    }
  )

  scenario(
    'authz',
    'approving a join request makes it the active organization only if the user had none',
    async (s) => {
      // Had none: pendingA waits for A and has no active organization
      signInAs(s.user.adminA)
      await approveJoinRequest({ userId: s.user.pendingA.id, role: 'MEMBER' })
      expect((await seenAs('clerk_pendingA')).organizationId).toEqual(
        s.organization.A.id
      )

      // Had one: memberB works in B and asks to join A
      signInAs(s.user.memberB)
      await requestToJoinOrganization({ organizationId: s.organization.A.id })
      signInAs(s.user.adminA)
      await approveJoinRequest({ userId: s.user.memberB.id, role: 'MEMBER' })
      expect((await seenAs('clerk_memberB')).organizationId).toEqual(
        s.organization.B.id
      )
    }
  )

  scenario(
    'authz',
    'approving a join request does not move a user whose fallback organization is usable',
    async (s) => {
      // memberB has no stored active organization, so works in B by fallback
      await db.user.update({
        where: { id: s.user.memberB.id },
        data: { activeOrganizationId: null },
      })
      signInAs(s.user.memberB)
      await requestToJoinOrganization({ organizationId: s.organization.A.id })

      signInAs(s.user.adminA)
      await approveJoinRequest({ userId: s.user.memberB.id, role: 'MEMBER' })

      expect((await seenAs('clerk_memberB')).organizationId).toEqual(
        s.organization.B.id
      )
    }
  )

  scenario(
    'authz',
    'a superuser sees the status of users in any organization',
    async (s) => {
      signInAs(s.user.superuser) // working in B

      const listed = await usersByOrganization({
        organizationId: s.organization.A.id,
      })
      const root = withoutPromiseTypes(listed).find(
        (u) => u.username === 'pendingA'
      )
      const status = UserFields.status as (a: unknown, o: unknown) => unknown

      expect(await status({}, { root })).toEqual('PENDING')
    }
  )

  scenario(
    'authz',
    'an admin cannot see the bank details of someone who only asked to join',
    async (s) => {
      signInAs(s.user.adminA)
      const iban = UserFields.iban as (a: unknown, o: unknown) => unknown

      expect(await iban({}, { root: s.user.pendingA })).toEqual(null)
    }
  )

  // Roles

  scenario('authz', 'an admin can promote a member to admin', async (s) => {
    signInAs(s.user.adminA)

    await setMemberRole({ userId: s.user.memberA1.id, role: 'ADMIN' })

    expect((await seenAs('clerk_memberA1')).roles).toEqual(['admin'])
  })

  scenario('authz', 'an admin can demote another admin', async (s) => {
    signInAs(s.user.adminA)
    await setMemberRole({ userId: s.user.memberA1.id, role: 'ADMIN' })

    await setMemberRole({ userId: s.user.memberA1.id, role: 'MEMBER' })

    expect((await seenAs('clerk_memberA1')).roles).toEqual(['member'])
  })

  scenario('authz', 'an admin cannot change their own role', async (s) => {
    signInAs(s.user.adminA)
    await setMemberRole({ userId: s.user.memberA1.id, role: 'ADMIN' }) // so adminA is not the last admin

    await expect(
      setMemberRole({ userId: s.user.adminA.id, role: 'MEMBER' })
    ).rejects.toThrow(ForbiddenError)

    expect((await seenAs('clerk_adminA')).roles).toEqual(['admin'])
  })

  scenario('authz', 'a member cannot change roles', async (s) => {
    signInAs(s.user.memberA1)

    await expect(
      setMemberRole({ userId: s.user.memberA1.id, role: 'ADMIN' })
    ).rejects.toThrow(ForbiddenError)
    await expect(
      setMemberRole({ userId: s.user.memberA2.id, role: 'ADMIN' })
    ).rejects.toThrow(ForbiddenError)

    expect((await seenAs('clerk_memberA2')).roles).toEqual(['member'])
  })

  scenario(
    'authz',
    'an admin cannot change roles in another organization',
    async (s) => {
      signInAs(s.user.adminB)

      await expect(
        setMemberRole({ userId: s.user.memberA1.id, role: 'ADMIN' })
      ).rejects.toThrow(ForbiddenError)
      await expect(
        setMemberRole({
          userId: s.user.memberA1.id,
          role: 'ADMIN',
          organizationId: s.organization.A.id,
        })
      ).rejects.toThrow(ForbiddenError)

      expect((await seenAs('clerk_memberA1')).roles).toEqual(['member'])
    }
  )

  scenario('authz', 'a role can only be set on an active member', async (s) => {
    signInAs(s.user.adminA)

    await expect(
      setMemberRole({ userId: s.user.pendingA.id, role: 'ADMIN' })
    ).rejects.toThrow(ForbiddenError)

    expect((await seenAs('clerk_pendingA')).status).toEqual('PENDING')
  })

  scenario(
    'authz',
    'the last active admin of an organization cannot be demoted',
    async (s) => {
      signInAs(s.user.superuser) // working in B

      await expect(
        setMemberRole({
          userId: s.user.adminA.id,
          role: 'MEMBER',
          organizationId: s.organization.A.id,
        })
      ).rejects.toThrow(ForbiddenError)

      expect((await seenAs('clerk_adminA')).roles).toEqual(['admin'])
    }
  )

  // Deactivation

  scenario(
    'authz',
    'the last active admin of an organization cannot be deactivated',
    async (s) => {
      signInAs(s.user.superuser) // working in B

      await expect(
        deactivateMember({
          userId: s.user.adminA.id,
          organizationId: s.organization.A.id,
        })
      ).rejects.toThrow(ForbiddenError)

      expect((await seenAs('clerk_adminA')).roles).toEqual(['admin'])
    }
  )

  scenario('authz', 'a deactivated member is refused everywhere', async (s) => {
    signInAs(s.user.adminA)

    await deactivateMember({ userId: s.user.memberA1.id })

    const seen = await seenAs('clerk_memberA1')
    expect(seen.roles).toEqual([])
    mockCurrentUser(seen)
    expect(() => expenses()).toThrow(ForbiddenError)
  })

  scenario(
    'authz',
    'deactivating a member leaves their other memberships alone',
    async (s) => {
      signInAs(s.user.adminA)

      await deactivateMember({ userId: s.user.multi.id })

      expect(await seenAs('clerk_multi')).toMatchObject({
        organizationId: s.organization.B.id,
        roles: ['admin'],
      })
    }
  )

  scenario(
    'authz',
    'an admin cannot deactivate a member of another organization',
    async (s) => {
      signInAs(s.user.adminB)

      await expect(
        deactivateMember({ userId: s.user.memberA1.id })
      ).rejects.toThrow(ForbiddenError)

      expect((await seenAs('clerk_memberA1')).roles).toEqual(['member'])
    }
  )

  scenario('authz', 'a member cannot deactivate members', async (s) => {
    signInAs(s.user.memberA1)

    await expect(
      deactivateMember({ userId: s.user.memberA2.id })
    ).rejects.toThrow(ForbiddenError)

    expect((await seenAs('clerk_memberA2')).roles).toEqual(['member'])
  })

  scenario(
    'authz',
    'an admin can reactivate a deactivated member',
    async (s) => {
      signInAs(s.user.adminA)

      await reactivateMember({ userId: s.user.inactiveA.id })

      expect((await seenAs('clerk_inactiveA')).roles).toEqual(['member'])
    }
  )

  scenario(
    'authz',
    'reactivating does not approve a join request',
    async (s) => {
      signInAs(s.user.adminA)

      await expect(
        reactivateMember({ userId: s.user.pendingA.id })
      ).rejects.toThrow(ForbiddenError)

      expect((await seenAs('clerk_pendingA')).status).toEqual('PENDING')
    }
  )

  // Superuser

  scenario(
    'authz',
    'a superuser can manage members of any organization',
    async (s) => {
      signInAs(s.user.superuser) // working in B, member there only
      const inA = { organizationId: s.organization.A.id }

      await approveJoinRequest({
        userId: s.user.pendingA.id,
        role: 'MEMBER',
        ...inA,
      })
      await setMemberRole({ userId: s.user.memberA1.id, role: 'ADMIN', ...inA })
      await deactivateMember({ userId: s.user.memberA2.id, ...inA })
      await reactivateMember({ userId: s.user.inactiveA.id, ...inA })

      expect((await seenAs('clerk_pendingA')).roles).toEqual(['member'])
      expect((await seenAs('clerk_memberA1')).roles).toEqual(['admin'])
      expect((await seenAs('clerk_memberA2')).roles).toEqual([])
      expect((await seenAs('clerk_inactiveA')).roles).toEqual(['member'])
    }
  )

  scenario(
    'authz',
    'every membership change is recorded in the audit log',
    async (s) => {
      signInAs(s.user.adminA)

      await approveJoinRequest({ userId: s.user.pendingA.id, role: 'MEMBER' })
      await setMemberRole({ userId: s.user.memberA1.id, role: 'ADMIN' })
      await deactivateMember({ userId: s.user.memberA2.id })
      await reactivateMember({ userId: s.user.inactiveA.id })
      signInAs(s.user.memberB)
      await requestToJoinOrganization({ organizationId: s.organization.A.id })
      signInAs(s.user.adminA)
      await rejectJoinRequest({ userId: s.user.memberB.id })

      const rows = await db.auditLog.findMany({ orderBy: { id: 'asc' } })
      expect(
        rows.map((r) => [
          r.action,
          r.actorUserId,
          r.targetId,
          (r.details as { organizationId: number }).organizationId,
        ])
      ).toEqual([
        [
          'membership.approve',
          s.user.adminA.id,
          String(s.user.pendingA.id),
          s.organization.A.id,
        ],
        [
          'membership.setRole',
          s.user.adminA.id,
          String(s.user.memberA1.id),
          s.organization.A.id,
        ],
        [
          'membership.deactivate',
          s.user.adminA.id,
          String(s.user.memberA2.id),
          s.organization.A.id,
        ],
        [
          'membership.reactivate',
          s.user.adminA.id,
          String(s.user.inactiveA.id),
          s.organization.A.id,
        ],
        [
          'membership.reject',
          s.user.adminA.id,
          String(s.user.memberB.id),
          s.organization.A.id,
        ],
      ])
    }
  )

  // <slices>
})

describe('relations', () => {
  const field = (name: string, root: unknown) =>
    (UserFields[name] as (a: unknown, o: unknown) => unknown)({}, { root })

  scenario('authz', "a member cannot see another member's IBAN", async (s) => {
    signInAs(s.user.memberA2)

    expect(await field('iban', s.user.memberA1)).toEqual(null)
  })

  scenario(
    'authz',
    "an admin can see a member's IBAN in their organization",
    async (s) => {
      signInAs(s.user.adminA)

      expect(await field('iban', s.user.memberA1)).toEqual('IBAN-memberA1')
    }
  )

  scenario(
    'authz',
    'an admin cannot see the IBAN of a user in another organization',
    async (s) => {
      signInAs(s.user.adminB)

      expect(await field('iban', s.user.memberA1)).toEqual(null)
    }
  )

  scenario(
    'authz',
    "a member cannot see another member's home address",
    async (s) => {
      signInAs(s.user.memberA2)

      expect(await field('homeAddress', s.user.memberA1)).toEqual(null)
    }
  )

  scenario(
    'authz',
    "a member cannot reach another member's trips through the user",
    async (s) => {
      signInAs(s.user.memberA2)

      expect(await field('trips', s.user.memberA1)).toEqual([])
    }
  )

  scenario('authz', 'a member can see their own IBAN and trips', async (s) => {
    signInAs(s.user.memberA1)

    expect(await field('iban', s.user.memberA1)).toEqual('IBAN-memberA1')
    expect(
      ((await field('trips', s.user.memberA1)) as { id: number }[])
        .map((t) => t.id)
        .sort()
    ).toEqual([s.trip.draftA1.id, s.trip.pendingA1.id].sort())
  })

  scenario(
    'authz',
    'an admin sees the role each user has in their organization',
    async (s) => {
      signInAs(s.user.adminA)

      const listed = await usersByOrganization({
        organizationId: s.organization.A.id,
      })
      const roleOf = async (username: string) =>
        field(
          'role',
          withoutPromiseTypes(listed).find((u) => u.username === username)
        )

      expect(await roleOf('adminA')).toEqual('ADMIN')
      expect(await roleOf('multi')).toEqual('MEMBER') // admin in B, member in A
      expect(await roleOf('pendingA')).toEqual(null)
    }
  )
})
