// Pure membership rules, no imports: scripts load this too (docs/auth-hardening-plan.md §7b).

export const OLDEST_FIRST = [
  { createdAt: 'asc' as const },
  { id: 'asc' as const },
]

type Candidate = {
  organizationId: number
  role: 'ADMIN' | 'MEMBER' | null
  status: 'PENDING' | 'ACTIVE' | 'INACTIVE'
  // Include it wherever memberships are loaded: a deactivated organization makes every membership in it INACTIVE
  Organization?: { status: 'ACTIVE' | 'INACTIVE' }
}

/** The membership's status, counting a deactivated organization as deactivating the membership. */
export const statusOf = (m: Candidate) =>
  m.Organization?.status === 'INACTIVE' ? 'INACTIVE' : m.status

/** The user's ACTIVE membership in that organization, if any. */
export const activeIn = <M extends Candidate>(
  memberships: M[],
  organizationId: number | null | undefined
) =>
  memberships.find(
    (m) => m.organizationId === organizationId && statusOf(m) === 'ACTIVE'
  )

/**
 * The membership a user works in (rule 4): the stored active organization if still ACTIVE, else the oldest one
 * where they are admin, else the oldest active one. Pass the memberships oldest first.
 * ponytail: "oldest admin membership" stands in for "the organization they created"; add Organization.createdById
 * if those ever differ in practice
 */
export const usableMembership = <M extends Candidate>(
  memberships: M[],
  storedOrganizationId: number | null | undefined
) =>
  activeIn(memberships, storedOrganizationId) ??
  memberships.find((m) => statusOf(m) === 'ACTIVE' && m.role === 'ADMIN') ??
  memberships.find((m) => statusOf(m) === 'ACTIVE')

/** Rule 5: the status a user without a usable membership gets. */
export const statusWithout = (memberships: Candidate[]) =>
  memberships.some((m) => statusOf(m) === 'PENDING')
    ? ('PENDING' as const)
    : null
