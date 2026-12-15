import { manageUser } from 'src/services/superuser/superuser'

import { getCurrentUser } from './auth'
import { signInAs } from './authz.testHelpers'

const currentUserFor = (clerkId: string, claims: object = {}) =>
  getCurrentUser(
    { id: clerkId, ...claims },
    { token: '', type: 'clerk' },
    {} as never
  )

describe('getCurrentUser', () => {
  scenario('authz', 'an unknown Clerk user has no roles', async () => {
    const result = await currentUserFor('clerk_unknown', {
      metadata: { roles: ['admin'] },
    })

    expect(result).toMatchObject({ roles: [], dbUserId: null })
  })

  scenario('authz', 'a user waiting for approval has no roles', async () => {
    const result = await currentUserFor('clerk_pendingA', {
      metadata: { roles: ['member'] },
    })

    expect(result.roles).toEqual([])
  })

  scenario(
    'authz',
    'an active member gets their roles and status',
    async () => {
      const result = await currentUserFor('clerk_memberA1', {
        metadata: { roles: ['member'] },
      })

      expect(result).toMatchObject({ roles: ['member'], status: 'ACTIVE' })
    }
  )

  scenario(
    'authz',
    'organization comes from the database, not the token',
    async (s) => {
      const result = await currentUserFor('clerk_memberA1', {
        metadata: { organizationId: s.organization.B.id },
      })

      expect(result.organizationId).toEqual(s.organization.A.id)
    }
  )

  scenario(
    'authz',
    'the current user has exactly the documented fields',
    async () => {
      const result = await currentUserFor('clerk_memberA1', {
        email: 'x@example.com',
        sid: 'session',
        foo: 'bar',
      })

      expect(Object.keys(result).sort()).toEqual([
        'dbUserId',
        'id',
        'isSuperuser',
        'organizationId',
        'role',
        'roles',
        'status',
      ])
    }
  )

  scenario('authz', 'roles come from the database, not Clerk', async () => {
    const result = await currentUserFor('clerk_memberA1', {
      metadata: { roles: ['admin'] },
    })

    expect(result.roles).toEqual(['member'])
  })

  scenario('authz', 'an admin gets the admin role', async () => {
    const result = await currentUserFor('clerk_adminA')

    expect(result.roles).toEqual(['admin'])
  })

  scenario(
    'authz',
    'a superuser gets the superuser role as well as their organization role',
    async () => {
      const result = await currentUserFor('clerk_superuser')

      expect(result.roles).toEqual(['member', 'superuser'])
    }
  )

  scenario('authz', 'a deactivated user has no roles', async () => {
    const result = await currentUserFor('clerk_inactiveA', {
      metadata: { roles: ['member'] },
    })

    expect(result).toMatchObject({
      roles: [],
      status: null,
      organizationId: null,
    })
  })

  scenario(
    'authz',
    'a user whose active organization was deactivated falls back to the organization they created',
    async (s) => {
      signInAs(s.user.superuser)
      await manageUser({
        id: s.user.multi.id,
        input: { organizationId: s.organization.A.id, status: 'INACTIVE' },
      })

      const result = await currentUserFor('clerk_multi')

      expect(result).toMatchObject({
        organizationId: s.organization.B.id,
        roles: ['admin'],
      })
    }
  )

  // <slices>
})
