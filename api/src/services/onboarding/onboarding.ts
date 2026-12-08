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

export const myMembership: QueryResolvers['myMembership'] = async () => null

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
  async () => null

export const cancelJoinRequest: MutationResolvers['cancelJoinRequest'] =
  async () => false
