import { ForbiddenError, UserInputError } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'

import {
  withoutPromiseTypes,
  seenAs,
  signInAs,
} from '../../lib/authz.testHelpers'

import {
  organizations,
  organization,
  createOrganization,
  updateOrganization,
  deleteOrganization,
  deactivateMyOrganization,
  updateMyOrganization,
  Organization,
} from './organizations'

describe('organizations', () => {
  scenario(
    'authz',
    'a superuser creates, updates and deletes an organization',
    async (s) => {
      signInAs(s.user.superuser)

      const created = await createOrganization({
        input: { regnr: 'reg000003', name: 'Org C' },
      })
      const updated = await updateOrganization({
        id: created.id,
        input: { regnr: 'reg000004' },
      })
      await deleteOrganization({ id: created.id })

      expect(updated.regnr).toEqual('reg000004')
      expect(
        withoutPromiseTypes(await organizations())
          .map((o) => o.name)
          .sort()
      ).toEqual(['Org A', 'Org B'])
    }
  )
})

describe('access', () => {
  scenario(
    'authz',
    'a user without membership can list organizations',
    async (s) => {
      signInAs(s.user.pendingA)

      expect(
        withoutPromiseTypes(await organizations())
          .map((o) => o.name)
          .sort()
      ).toEqual(['Org A', 'Org B'])
    }
  )

  scenario(
    'authz',
    'listing organizations does not reveal their members',
    async (s) => {
      for (const u of [s.user.pendingA, s.user.memberA1, s.user.adminB]) {
        signInAs(u)

        expect(
          await Organization.users({}, { root: s.organization.A } as never)
        ).toEqual([])
      }
    }
  )

  scenario(
    'authz',
    'an admin sees the members of their own organization',
    async (s) => {
      signInAs(s.user.adminA)

      const users = (await Organization.users({}, {
        root: s.organization.A,
      } as never)) as { id: number }[]

      expect(users.map((u) => u.id)).toContain(s.user.memberA1.id)
    }
  )

  scenario('authz', 'a user cannot open another organization', async (s) => {
    signInAs(s.user.adminB)

    await expect(organization({ id: s.organization.A.id })).rejects.toThrow(
      ForbiddenError
    )
    signInAs(s.user.adminA)
    expect((await organization({ id: s.organization.A.id })).name).toEqual(
      'Org A'
    )
  })

  scenario(
    'authz',
    'a member cannot create an organization directly',
    async (s) => {
      signInAs(s.user.memberA1)

      await expect(
        createOrganization({ input: { regnr: 'reg000005', name: 'Mine' } })
      ).rejects.toThrow(ForbiddenError)
    }
  )

  scenario(
    'authz',
    'an admin cannot change or delete their organization',
    async (s) => {
      signInAs(s.user.adminA)

      await expect(
        updateOrganization({
          id: s.organization.A.id,
          input: { name: 'Hacked' },
        })
      ).rejects.toThrow(ForbiddenError)
      await expect(
        deleteOrganization({ id: s.organization.A.id })
      ).rejects.toThrow(ForbiddenError)
      expect((await organization({ id: s.organization.A.id })).name).toEqual(
        'Org A'
      )
    }
  )

  scenario(
    'authz',
    'deleting an organization is recorded in the audit log',
    async (s) => {
      signInAs(s.user.superuser)
      const created = await createOrganization({
        input: { regnr: 'reg000006', name: 'Org D' },
      })

      await deleteOrganization({ id: created.id })

      expect(await db.auditLog.findMany()).toMatchObject([
        {
          action: 'organization.delete',
          targetType: 'Organization',
          targetId: String(created.id),
          actorUserId: s.user.superuser.id,
        },
      ])
    }
  )

  scenario(
    'authz',
    'an admin can change the name and description of their organization',
    async (s) => {
      signInAs(s.user.adminA)

      await updateMyOrganization({
        input: { name: 'Org A renamed', description: 'About A' },
      })

      expect(
        await db.organization.findUnique({ where: { id: s.organization.A.id } })
      ).toMatchObject({ name: 'Org A renamed', description: 'About A' })
    }
  )

  scenario(
    'authz',
    'an admin changes only their active organization',
    async (s) => {
      signInAs(s.user.multi, s.organization.B.id)

      await updateMyOrganization({ input: { name: 'Org B renamed' } })

      expect(
        withoutPromiseTypes(await organizations())
          .map((o) => o.name)
          .sort()
      ).toEqual(['Org A', 'Org B renamed'])
    }
  )

  scenario(
    'authz',
    'a member cannot change or deactivate their organization',
    async (s) => {
      signInAs(s.user.memberA1)

      await expect(
        updateMyOrganization({ input: { name: 'Hacked' } })
      ).rejects.toThrow(ForbiddenError)
      await expect(
        deactivateMyOrganization({ confirmName: 'Org A' })
      ).rejects.toThrow(ForbiddenError)
      expect(
        await db.organization.findUnique({ where: { id: s.organization.A.id } })
      ).toMatchObject({ name: 'Org A', status: 'ACTIVE' })
    }
  )

  scenario(
    'authz',
    'an admin deactivates their organization only after typing its name',
    async (s) => {
      signInAs(s.user.adminA)

      await expect(
        deactivateMyOrganization({ confirmName: 'Org B' })
      ).rejects.toThrow(UserInputError)
      expect(
        (
          await db.organization.findUnique({
            where: { id: s.organization.A.id },
          })
        ).status
      ).toEqual('ACTIVE')

      const result = await deactivateMyOrganization({ confirmName: 'Org A' })

      expect(result).toMatchObject({
        id: s.organization.A.id,
        status: 'INACTIVE',
      })
      expect(result.deactivatedAt).toBeInstanceOf(Date)
    }
  )

  scenario(
    'authz',
    'members of a deactivated organization lose access to it',
    async (s) => {
      signInAs(s.user.adminA)

      await deactivateMyOrganization({ confirmName: 'Org A' })

      expect(await seenAs('clerk_adminA')).toMatchObject({
        organizationId: null,
        roles: [],
        status: null,
      })
      expect((await seenAs('clerk_memberA1')).roles).toEqual([])
      expect(await seenAs('clerk_multi')).toMatchObject({
        organizationId: s.organization.B.id,
        roles: ['admin'],
      })
    }
  )

  scenario(
    'authz',
    'a deactivated organization keeps its users and data until a superuser deletes it',
    async (s) => {
      signInAs(s.user.adminA)

      await deactivateMyOrganization({ confirmName: 'Org A' })

      expect(
        await db.user.count({ where: { id: s.user.memberA1.id } })
      ).toEqual(1)
      expect(
        await db.trip.count({ where: { userId: s.user.memberA1.id } })
      ).toEqual(2)
    }
  )

  scenario(
    'authz',
    'only a superuser sees a deactivated organization in the list',
    async (s) => {
      signInAs(s.user.adminA)
      await deactivateMyOrganization({ confirmName: 'Org A' })

      signInAs(s.user.memberB)
      expect(
        withoutPromiseTypes(await organizations()).map((o) => o.name)
      ).toEqual(['Org B'])
      signInAs(s.user.superuser)
      expect(
        withoutPromiseTypes(await organizations())
          .map((o) => [o.name, o.status])
          .sort()
      ).toEqual([
        ['Org A', 'INACTIVE'],
        ['Org B', 'ACTIVE'],
      ])
    }
  )

  scenario(
    'authz',
    'a superuser can reactivate a deactivated organization',
    async (s) => {
      signInAs(s.user.adminA)
      await deactivateMyOrganization({ confirmName: 'Org A' })

      signInAs(s.user.superuser)
      await updateOrganization({
        id: s.organization.A.id,
        input: { status: 'ACTIVE' },
      })

      expect((await seenAs('clerk_memberA1')).roles).toEqual(['member'])
    }
  )

  scenario(
    'authz',
    'changing and deactivating an organization are recorded in the audit log',
    async (s) => {
      signInAs(s.user.adminA)

      await updateMyOrganization({ input: { description: 'About A' } })
      await deactivateMyOrganization({ confirmName: 'Org A' })

      expect(
        (await db.auditLog.findMany({ orderBy: { id: 'asc' } })).map((l) => [
          l.action,
          l.targetId,
          l.actorUserId,
        ])
      ).toEqual([
        ['organization.update', String(s.organization.A.id), s.user.adminA.id],
        [
          'organization.deactivate',
          String(s.organization.A.id),
          s.user.adminA.id,
        ],
      ])
    }
  )

  // <slices>
})
