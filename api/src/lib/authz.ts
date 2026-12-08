import { ForbiddenError } from '@redwoodjs/graphql-server'

// Shared access rules (docs/auth-hardening-plan.md §2.3). Covered through the service tests.

export const me = () => {
  const u = context.currentUser
  if (!u?.dbUserId || u.status !== 'ACTIVE') {
    throw new ForbiddenError('Your membership is not active')
  }
  return u
}

/**
 * Where a user-owned record gets its organization from: the RECORD's organization (via its project),
 * never the owner's. A user can be in several organizations (D10).
 */
const IN_ORG = {
  trip: (o: number) => ({ Project: { organizationId: o } }),
}

/** Prisma `where` for records a user may WRITE in the active organization: always only their own. */
export const writableByMe = (model: keyof typeof IN_ORG) => {
  const u = me()
  return { AND: [IN_ORG[model](u.organizationId), { userId: u.dbUserId }] }
}
