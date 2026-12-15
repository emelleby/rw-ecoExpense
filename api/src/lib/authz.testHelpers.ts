import { getCurrentUser } from 'src/lib/auth'
import { statusWithout, usableMembership } from 'src/lib/memberships'

// Signs in a scenario user the way getCurrentUser would see them (same membership rules).
// Pass an organization id to act in another of their memberships.
export const signInAs = (
  u: {
    id: number
    clerkId: string | null
    isSuperuser: boolean
    activeOrganizationId?: number | null
    Membership: {
      organizationId: number
      role: 'ADMIN' | 'MEMBER' | null
      status: 'PENDING' | 'ACTIVE' | 'INACTIVE'
    }[]
  },
  organizationId = u.activeOrganizationId
) => {
  const m = usableMembership(u.Membership, organizationId)
  return mockCurrentUser({
    id: u.clerkId,
    dbUserId: u.id,
    organizationId: m?.organizationId ?? null,
    role: m?.role ?? null,
    isSuperuser: u.isSuperuser,
    status: m ? 'ACTIVE' : statusWithout(u.Membership),
    roles: m
      ? [m.role?.toLowerCase(), u.isSuperuser && 'superuser'].filter(Boolean)
      : [],
  })
}

// What getCurrentUser (seam B) makes of a Clerk user right now
export const seenAs = (clerkId: string) =>
  getCurrentUser({ id: clerkId }, { token: '', type: 'clerk' }, {} as never)

// Generated resolver types say a list may hold promises (`T | Promise<T>`), but
// our services return plain rows. This only narrows the type for tests.
export const withoutPromiseTypes = <T>(items: ReadonlyArray<T | Promise<T>>) =>
  items as T[]
