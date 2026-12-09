import { getCurrentUser } from 'src/lib/auth'

// Signs in a scenario user the way getCurrentUser would see them (membership from the database).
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
  organizationId = u.activeOrganizationId ?? u.Membership[0]?.organizationId
) => {
  const m = u.Membership.find((m) => m.organizationId === organizationId)
  return mockCurrentUser({
    id: u.clerkId,
    dbUserId: u.id,
    organizationId: m?.organizationId ?? null,
    role: m?.role ?? null,
    isSuperuser: u.isSuperuser,
    status: m?.status ?? null,
    roles:
      m?.status === 'ACTIVE'
        ? [m.role?.toLowerCase(), u.isSuperuser && 'superuser'].filter(Boolean)
        : [],
  })
}

// What getCurrentUser (seam B) makes of a Clerk user right now
export const seenAs = (clerkId: string) =>
  getCurrentUser({ id: clerkId }, { token: '', type: 'clerk' }, {} as never)
