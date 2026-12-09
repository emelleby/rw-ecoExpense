// Pure membership rules, no imports: scripts load this too (docs/auth-hardening-plan.md §7b).

export const OLDEST_FIRST = [
  { createdAt: 'asc' as const },
  { id: 'asc' as const },
]

type Candidate = {
  organizationId: number
  role: 'ADMIN' | 'MEMBER' | null
  status: 'PENDING' | 'ACTIVE' | 'INACTIVE'
}

/** The user's ACTIVE membership in that organization, if any. */
export const activeIn = <M extends Candidate>(
  memberships: M[],
  organizationId: number | null | undefined
) =>
  memberships.find(
    (m) => m.organizationId === organizationId && m.status === 'ACTIVE'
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
  memberships.find((m) => m.status === 'ACTIVE' && m.role === 'ADMIN') ??
  memberships.find((m) => m.status === 'ACTIVE')
