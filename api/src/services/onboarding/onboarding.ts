import { clerkClient } from '@clerk/express'
import type { QueryResolvers, MutationResolvers } from 'types/graphql'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'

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

// ponytail: one User row = one membership until Phase M moves this to the Membership table
const membershipOf = async (clerkId: string) => {
  const u = await db.user.findUnique({
    where: { clerkId },
    select: { status: true, role: true, Organization: true },
  })
  return u && { status: u.status, role: u.role, organization: u.Organization }
}

// ponytail: until Phase M a user holds one membership, whatever its status
const assertNoMembership = async (clerkId: string) => {
  if (await membershipOf(clerkId)) {
    throw new ForbiddenError('You already belong to an organization')
  }
}

export const myMembership: QueryResolvers['myMembership'] = () =>
  membershipOf(context.currentUser.id as string)

export const onboardCreateOrganization: MutationResolvers['onboardCreateOrganization'] =
  async ({ input }) => {
    const clerkId = context.currentUser.id as string
    await assertNoMembership(clerkId)
    // One nested create: the organization and its admin exist together or not at all
    const admin = await db.user
      .create({
        data: {
          ...(await profileFromClerk(clerkId)),
          role: 'ADMIN',
          status: 'ACTIVE',
          Organization: { create: input },
        },
        select: { Organization: true },
      })
      .catch(handleUniqueConstraintError)
    return admin.Organization
  }

export const requestToJoinOrganization: MutationResolvers['requestToJoinOrganization'] =
  async ({ organizationId }) => {
    const clerkId = context.currentUser.id as string
    await assertNoMembership(clerkId)
    await db.user.create({
      data: { ...(await profileFromClerk(clerkId)), organizationId },
    })
    return membershipOf(clerkId)
  }

export const cancelJoinRequest: MutationResolvers['cancelJoinRequest'] =
  async () => {
    const { count } = await db.user.deleteMany({
      where: { clerkId: context.currentUser.id as string, status: 'PENDING' },
    })
    if (count === 0) throw new ForbiddenError('You have no request to cancel')
    return true
  }
