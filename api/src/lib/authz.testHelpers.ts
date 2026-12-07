// Phase 0 shape. Update it in Phase 2 (2.1) to match the new CurrentUser type.
export const signInAs = (
  u: {
    id: number
    clerkId: string | null
    organizationId: number
    status: string
  },
  clerkRoles: string[] = []
) =>
  mockCurrentUser({
    id: u.clerkId,
    dbUserId: u.id,
    organizationId: u.organizationId,
    status: u.status,
    roles: u.status === 'ACTIVE' ? clerkRoles : [],
  })
