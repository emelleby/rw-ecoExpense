import { ForbiddenError } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'

import { signInAs } from '../../lib/authz.testHelpers'

import {
  organizations,
  organization,
  createOrganization,
  updateOrganization,
  deleteOrganization,
  Organization,
} from './organizations'

describe('organizations', () => {
  scenario('authz', 'a superuser creates, updates and deletes an organization', async (s) => {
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
    expect((await organizations()).map((o) => o.name).sort()).toEqual([
      'Org A',
      'Org B',
    ])
  })
})

describe('access', () => {
  scenario('authz', 'a user without membership can list organizations', async (s) => {
    signInAs(s.user.pendingA)

    expect((await organizations()).map((o) => o.name).sort()).toEqual([
      'Org A',
      'Org B',
    ])
  })

  scenario('authz', 'listing organizations does not reveal their members', async (s) => {
    for (const u of [s.user.pendingA, s.user.memberA1, s.user.adminB]) {
      signInAs(u)

      expect(
        await Organization.users({}, { root: s.organization.A } as never)
      ).toEqual([])
    }
  })

  scenario('authz', 'an admin sees the members of their own organization', async (s) => {
    signInAs(s.user.adminA)

    const users = (await Organization.users({}, {
      root: s.organization.A,
    } as never)) as { id: number }[]

    expect(users.map((u) => u.id)).toContain(s.user.memberA1.id)
  })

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

  scenario('authz', 'a member cannot create an organization directly', async (s) => {
    signInAs(s.user.memberA1)

    await expect(
      createOrganization({ input: { regnr: 'reg000005', name: 'Mine' } })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'an admin cannot change or delete their organization', async (s) => {
    signInAs(s.user.adminA)

    await expect(
      updateOrganization({ id: s.organization.A.id, input: { name: 'Hacked' } })
    ).rejects.toThrow(ForbiddenError)
    await expect(deleteOrganization({ id: s.organization.A.id })).rejects.toThrow(
      ForbiddenError
    )
    expect((await organization({ id: s.organization.A.id })).name).toEqual(
      'Org A'
    )
  })

  scenario('authz', 'deleting an organization is recorded in the audit log', async (s) => {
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
  })

  // <slices>
})
