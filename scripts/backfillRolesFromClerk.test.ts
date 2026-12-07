import { clerkClient } from '@clerk/express'

import { db } from 'api/src/lib/db'

import backfill from './backfillRolesFromClerk'

jest.mock('@clerk/express', () => ({
  clerkClient: { users: { getUserList: jest.fn() } },
}))

// Clerk's publicMetadata per Clerk id
const clerkHas = (metadata: Record<string, object>) =>
  (clerkClient.users.getUserList as jest.Mock).mockResolvedValue({
    data: Object.entries(metadata).map(([id, publicMetadata]) => ({
      id,
      publicMetadata,
    })),
  })

// The state production is in before the backfill: nobody has a role yet
const noRoles = () =>
  db.user.updateMany({ data: { role: null, isSuperuser: false } })

const membership = (id: number) =>
  db.user.findUnique({
    where: { id },
    select: { role: true, isSuperuser: true },
  })

describe('backfillRolesFromClerk', () => {
  scenario('authz', 'a Clerk admin becomes an ADMIN', async (s) => {
    await noRoles()
    clerkHas({ clerk_memberA1: { roles: ['admin'] } })

    await backfill({ args: {} })

    expect((await membership(s.user.memberA1.id)).role).toEqual('ADMIN')
  })

  scenario('authz', 'a Clerk member becomes a MEMBER', async (s) => {
    await noRoles()
    clerkHas({ clerk_memberA1: { roles: ['member'] } })

    await backfill({ args: {} })

    expect((await membership(s.user.memberA1.id)).role).toEqual('MEMBER')
  })


  scenario('authz', 'a Clerk superuser gets the superuser flag and keeps their organization role', async (s) => {
    await noRoles()
    clerkHas({ clerk_superuser: { roles: ['member', 'superuser'] } })

    await backfill({ args: {} })

    expect(await membership(s.user.superuser.id)).toEqual({
      role: 'MEMBER',
      isSuperuser: true,
    })
  })


  scenario('authz', 'roles given as a single string are understood', async (s) => {
    await noRoles()
    clerkHas({ clerk_memberA1: { roles: 'admin' } })

    await backfill({ args: {} })

    expect((await membership(s.user.memberA1.id)).role).toEqual('ADMIN')
  })

  scenario('authz', 'a dry run changes nothing', async (s) => {
    await noRoles()
    clerkHas({ clerk_memberA1: { roles: ['admin'] } })

    const summary = await backfill({ args: { dryRun: true } })

    expect((await membership(s.user.memberA1.id)).role).toEqual(null)
    expect(summary.updated).toEqual(['memberA1@example.com'])
  })


  scenario('authz', 'a user whose Clerk organization differs from the database is left alone and reported', async (s) => {
    await noRoles()
    clerkHas({
      clerk_memberA1: { roles: 'admin', organizationId: s.organization.B.id },
    })

    const summary = await backfill({ args: {} })

    expect((await membership(s.user.memberA1.id)).role).toEqual(null)
    expect(summary.mismatched).toEqual(['memberA1@example.com'])
  })


  scenario('authz', 'a user with no Clerk role keeps no role', async (s) => {
    await noRoles()
    clerkHas({ clerk_memberA1: {} })

    await backfill({ args: {} })

    expect((await membership(s.user.memberA1.id)).role).toEqual(null)
  })


  scenario('authz', 'running the backfill twice gives the same result', async (s) => {
    await noRoles()
    clerkHas({ clerk_adminA: { roles: 'admin' } })

    await backfill({ args: {} })
    const second = await backfill({ args: {} })

    expect((await membership(s.user.adminA.id)).role).toEqual('ADMIN')
    expect(second.updated).toEqual([])
    expect(second.unchanged).toEqual(['adminA@example.com'])
  })

  scenario('authz', 'a superuser granted outside Clerk stays superuser', async (s) => {
    clerkHas({ clerk_superuser: { roles: 'member' } })

    await backfill({ args: {} })

    expect((await membership(s.user.superuser.id)).isSuperuser).toEqual(true)
  })

  scenario('authz', 'a Clerk user with a role but no database row is reported', async () => {
    clerkHas({ clerk_ghost: { roles: 'admin' } })

    const summary = await backfill({ args: {} })

    expect(summary.missingInDb).toEqual(['clerk_ghost'])
  })
})
