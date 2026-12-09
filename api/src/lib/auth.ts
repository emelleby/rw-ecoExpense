// import { useUser } from '@clerk/clerk-react'

import { AuthenticationError, ForbiddenError } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'
import { logger } from 'src/lib/logger'

/**
 * getCurrentUser returns the user information.
 * Once you're ready you can also return a collection of roles
 * for `requireAuth` and the Router to use.
 *
 * @param decoded - The decoded access token containing user info and JWT claims like `sub`. Note could be null.
 * @param { token, SupportedAuthTypes type } - The access token itself as well as the auth provider type
 * @param { APIGatewayEvent event, Context context } - An object which contains information from the invoker
 * such as headers and cookies, and the context information about the invocation such as IP Address
 *
 * @see https://github.com/redwoodjs/redwood/tree/main/packages/auth for examples
 */
/**
 * The signed-in user as the API sees it. Clerk supplies only `id` (identity); everything else comes from the
 * database. `organizationId`, `role` and `status` describe the membership in the active organization
 * (docs/auth-hardening-plan.md, D1 and D10). Services read them through `me()`, never from `User` directly.
 */
export type CurrentUser = {
  id: string // Clerk user id
  dbUserId: number | null
  organizationId: number | null
  role: 'MEMBER' | 'ADMIN' | null
  isSuperuser: boolean
  status: 'PENDING' | 'ACTIVE' | 'INACTIVE' | null
  roles: string[] // derived; used by @requireAuth(roles) and the web hasRole()
}

export const getCurrentUser = async (
  decoded,
  /* eslint-disable-next-line @typescript-eslint/no-unused-vars */
  { token, type },
  /* eslint-disable-next-line @typescript-eslint/no-unused-vars */
  { event, context }
): Promise<CurrentUser | null> => {
  if (!decoded) {
    logger.warn('Missing decoded user')
    return null
  }

  // Here we are trying to get the user from the database.
  const { id: clerkId } = decoded

  const dbUser = await db.user.findUnique({
    where: { clerkId },
    select: {
      id: true,
      isSuperuser: true,
      activeOrganizationId: true,
      Membership: {
        select: { organizationId: true, role: true, status: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      },
    },
  })

  // The active organization (docs/auth-hardening-plan.md §7b, rules 4 and 5). The stored one if it is still an
  // ACTIVE membership, else the oldest one where they are admin, else the oldest active one. Nothing is written here.
  // ponytail: "oldest admin membership" stands in for "the organization they created"; add Organization.createdById
  // if those ever differ in practice
  const memberships = dbUser?.Membership ?? []
  const active = memberships.filter((m) => m.status === 'ACTIVE')
  const membership =
    active.find((m) => m.organizationId === dbUser.activeOrganizationId) ??
    active.find((m) => m.role === 'ADMIN') ??
    active[0]

  // Roles come from the database ('admin' | 'member' | 'superuser'); only active members get any
  const roles: string[] = []
  if (membership?.role) roles.push(membership.role.toLowerCase())
  if (membership && dbUser.isSuperuser) roles.push('superuser')

  return {
    id: clerkId,
    dbUserId: dbUser?.id ?? null,
    organizationId: membership?.organizationId ?? null,
    role: membership?.role ?? null,
    isSuperuser: !!dbUser?.isSuperuser,
    status: membership
      ? 'ACTIVE'
      : memberships.some((m) => m.status === 'PENDING')
        ? 'PENDING'
        : null,
    roles,
  }
}

/**
 * The user is authenticated if there is a currentUser in the context
 *
 * @returns {boolean} - If the currentUser is authenticated
 */
export const isAuthenticated = () => {
  return !!context.currentUser
}

/**
 * When checking role membership, roles can be a single value, a list, or none.
 * You can use Prisma enums too (if you're using them for roles), just import your enum type from `@prisma/client`
 */
type AllowedRoles = 'admin' | 'member' | 'superuser' | string | string[]

/**
 * Checks if the currentUser is authenticated (and assigned one of the given roles)
 *
 * @param roles: {@link AllowedRoles} - Checks if the currentUser is assigned one of these roles
 *
 * @returns {boolean} - Returns true if the currentUser is logged in and assigned one of the given roles,
 * or when no roles are provided to check against. Otherwise returns false.
 */
export const hasRole = (roles: AllowedRoles): boolean => {
  if (!isAuthenticated()) {
    return false
  }

  const currentUserRoles = context.currentUser?.roles

  if (typeof roles === 'string') {
    if (typeof currentUserRoles === 'string') {
      // roles to check is a string, currentUser.roles is a string
      return currentUserRoles === roles
    } else if (Array.isArray(currentUserRoles)) {
      // roles to check is a string, currentUser.roles is an array
      return currentUserRoles?.some((allowedRole) => roles === allowedRole)
    }
  }

  if (Array.isArray(roles)) {
    if (Array.isArray(currentUserRoles)) {
      // roles to check is an array, currentUser.roles is an array
      return currentUserRoles?.some((allowedRole) =>
        roles.includes(allowedRole)
      )
    } else if (typeof currentUserRoles === 'string') {
      // roles to check is an array, currentUser.roles is a string
      return roles.some((allowedRole) => currentUserRoles === allowedRole)
    }
  }

  // roles not found
  return false
}

/**
 * Use requireAuth in your services to check that a user is logged in,
 * whether or not they are assigned a role, and optionally raise an
 * error if they're not.
 *
 * @param roles: {@link AllowedRoles} - When checking role membership, these roles grant access.
 *
 * @returns - If the currentUser is authenticated (and assigned one of the given roles)
 *
 * @throws {@link AuthenticationError} - If the currentUser is not authenticated
 * @throws {@link ForbiddenError} If the currentUser is not allowed due to role permissions
 *
 * @see https://github.com/redwoodjs/redwood/tree/main/packages/auth for examples
 */
export const requireAuth = ({ roles }: { roles?: AllowedRoles } = {}) => {
  if (!isAuthenticated()) {
    throw new AuthenticationError("You don't have permission to do that.")
  }

  // Signed-in users without an active membership use @requireSignedIn fields only
  if (context.currentUser.status !== 'ACTIVE') {
    throw new ForbiddenError('Your membership is not active')
  }

  if (roles && !hasRole(roles)) {
    throw new ForbiddenError("You don't have access to do that.")
  }
}
