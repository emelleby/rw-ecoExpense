import { clerkClient } from '@clerk/express'
import type { QueryResolvers, MutationResolvers } from 'types/graphql'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'
import { activeIn, OLDEST_FIRST, statusOf } from 'src/lib/memberships'

import { handleUniqueConstraintError } from '../organizations/organizations'

// Name and email come from Clerk, never from the browser
const profileFromClerk = async (clerkId: string) => {
  const u = await clerkClient.users.getUser(clerkId)
  const email = u.emailAddresses.find(
    (e) => e.id === u.primaryEmailAddressId
  )?.emailAddress
  return {
    clerkId,
    username: u.username ?? email,
    email,
    firstName: u.firstName,
    lastName: u.lastName,
  }
}

const clerkIdOf = () => context.currentUser.id as string

const membershipsOf = (clerkId: string) =>
  db.membership.findMany({
    where: { User: { clerkId } },
    include: { Organization: true },
    orderBy: OLDEST_FIRST,
  })

const toMembership = (
  m: Awaited<ReturnType<typeof membershipsOf>>[number]
) => ({
  status: statusOf(m),
  role: m.role,
  organization: m.Organization,
})

/** Adds a membership to the signed-in user, creating their User row from Clerk on first use. */
const addMembership = async (
  tx: Pick<typeof db, 'user'>,
  clerkId: string,
  membership: { organizationId: number; role?: 'ADMIN'; status?: 'ACTIVE' },
  activate = false
) => {
  const data = {
    Membership: { create: membership },
    ...(activate && { activeOrganizationId: membership.organizationId }),
  }
  const existing = await tx.user.findUnique({ where: { clerkId } })
  return existing
    ? tx.user.update({ where: { id: existing.id }, data })
    : tx.user.create({
        data: { ...(await profileFromClerk(clerkId)), ...data },
      })
}

export const myMemberships: QueryResolvers['myMemberships'] = async () =>
  (await membershipsOf(clerkIdOf())).map(toMembership)

export const createMyOrganization: MutationResolvers['createMyOrganization'] =
  async ({ input }) => {
    const clerkId = clerkIdOf()
    // Anyone signed in may create an organization at any time (§7b). The organization and its admin exist together or not at all
    return db
      .$transaction(async (tx) => {
        const organization = await tx.organization.create({ data: input })
        await addMembership(
          tx,
          clerkId,
          { organizationId: organization.id, role: 'ADMIN', status: 'ACTIVE' },
          true
        )
        return organization
      })
      .catch(handleUniqueConstraintError)
  }

export const requestToJoinOrganization: MutationResolvers['requestToJoinOrganization'] =
  async ({ organizationId }) => {
    const clerkId = clerkIdOf()
    const requested = async () =>
      (await membershipsOf(clerkId)).find(
        (m) => m.organizationId === organizationId
      )

    const organization = await db.organization.findUnique({
      where: { id: organizationId },
    })
    if (organization?.status !== 'ACTIVE') {
      throw new ForbiddenError('This organization does not take new members')
    }

    // Any membership there already (waiting, active or deactivated) settles it. The unique index says so, also when
    // the request is sent twice at once
    try {
      await addMembership(db, clerkId, { organizationId })
    } catch (error) {
      if (error.code !== 'P2002' || !(await requested())) throw error
      throw new ForbiddenError(
        'You already have a membership in this organization'
      )
    }
    return toMembership(await requested())
  }

export const switchOrganization: MutationResolvers['switchOrganization'] =
  async ({ organizationId }) => {
    const membership = activeIn(
      await membershipsOf(clerkIdOf()),
      organizationId
    )
    if (!membership) {
      throw new ForbiddenError(
        'You are not an active member of that organization'
      )
    }
    await db.user.update({
      where: { id: membership.userId },
      data: { activeOrganizationId: organizationId },
    })
    return toMembership(membership)
  }

export const cancelJoinRequest: MutationResolvers['cancelJoinRequest'] =
  async ({ organizationId }) => {
    const { count } = await db.membership.deleteMany({
      where: {
        User: { clerkId: clerkIdOf() },
        organizationId,
        status: 'PENDING',
      },
    })
    if (count === 0) throw new ForbiddenError('You have no request to cancel')
    return true
  }
