import { clerkClient } from '@clerk/express'
import type { QueryResolvers, MutationResolvers } from 'types/graphql'

import { db } from 'src/lib/db'

import { createOrganization } from '../organizations/organizations'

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

export const myMembership: QueryResolvers['myMembership'] = () =>
  membershipOf(context.currentUser.id as string)

export const onboardCreateOrganization: MutationResolvers['onboardCreateOrganization'] =
  async ({ input }) => {
    const profile = await profileFromClerk(context.currentUser.id as string)
    const org = await createOrganization({ input })
    await db.user.create({
      data: {
        ...profile,
        organizationId: org.id,
        role: 'ADMIN',
        status: 'ACTIVE',
      },
    })
    return org
  }

export const requestToJoinOrganization: MutationResolvers['requestToJoinOrganization'] =
  async ({ organizationId }) => {
    const clerkId = context.currentUser.id as string
    await db.user.create({
      data: { ...(await profileFromClerk(clerkId)), organizationId },
    })
    return membershipOf(clerkId)
  }

export const cancelJoinRequest: MutationResolvers['cancelJoinRequest'] =
  async () => false
