// Signs in a scenario user the way getCurrentUser would see them (roles from the database).
export const signInAs = (u: {
  id: number
  clerkId: string | null
  organizationId: number
  role: 'ADMIN' | 'MEMBER' | null
  isSuperuser: boolean
  status: string
}) =>
  mockCurrentUser({
    id: u.clerkId,
    dbUserId: u.id,
    organizationId: u.organizationId,
    role: u.role,
    isSuperuser: u.isSuperuser,
    status: u.status,
    roles:
      u.status === 'ACTIVE'
        ? [u.role?.toLowerCase(), u.isSuperuser && 'superuser'].filter(Boolean)
        : [],
  })
