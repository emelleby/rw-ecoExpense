import type {
  QueryResolvers,
  MutationResolvers,
  UserRelationResolvers,
  ResolversTypes,
} from 'types/graphql'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { hasRole, type CurrentUser } from 'src/lib/auth'
import {
  audit,
  isOrgAdmin,
  me,
  readableByMe,
  requireSuperuser,
} from 'src/lib/authz'
import { db } from 'src/lib/db'
import { OLDEST_FIRST, usableMembership } from 'src/lib/memberships'

/** The user's membership (any status) in an organization, or null. */
const membershipIn = async (userId: number, organizationId?: number | null) =>
  organizationId
    ? db.membership.findUnique({
        where: { userId_organizationId: { userId, organizationId } },
      })
    : null

const membershipHere = (userId: number) =>
  membershipIn(userId, context.currentUser?.organizationId)

// A User row is looked up once per organization, however many of its fields ask. Forgotten when the caller changes.
const rowCache = new WeakMap<
  object,
  { caller: unknown; byOrg: Map<number, ReturnType<typeof membershipIn>> }
>()

const rowMembership = (
  root: { id: number },
  organizationId?: number | null
) => {
  let entry = rowCache.get(root)
  if (!entry || entry.caller !== context.currentUser) {
    entry = { caller: context.currentUser, byOrg: new Map() }
    rowCache.set(root, entry)
  }
  if (!entry.byOrg.has(organizationId)) {
    entry.byOrg.set(organizationId, membershipIn(root.id, organizationId))
  }
  return entry.byOrg.get(organizationId)
}

// The organization a User row is shown in: the one that was listed or acted on, else the caller's active one
const shownMembership = (root: { id: number; viewedOrganizationId?: number }) =>
  rowMembership(
    root,
    root.viewedOrganizationId ?? context.currentUser?.organizationId
  )

// Superusers manage anyone; admins manage users with a membership in their active organization.
const assertCanManage = async (userId: number) => {
  if (hasRole('superuser')) return

  if (!hasRole('admin') || !(await membershipHere(userId))) {
    throw new ForbiddenError("You don't have access to this user")
  }
}

const assertSelfOrCanManage = async (userId: number) => {
  if (userId !== context.currentUser.dbUserId) await assertCanManage(userId)
}

type MembershipStatus = 'PENDING' | 'ACTIVE' | 'INACTIVE'

/**
 * The target's membership in the organization a membership mutation acts in (§8, 3.4): the caller's active
 * organization, or for superusers any organization they name. Refused unless it is in one of the given statuses.
 */
const manageableMembership = async (
  userId: number,
  organizationId: number | null | undefined,
  statuses: MembershipStatus[]
) => {
  const orgId = organizationId ?? context.currentUser.organizationId
  const allowed =
    hasRole('superuser') ||
    (hasRole('admin') && orgId === context.currentUser.organizationId)
  const membership = allowed && (await membershipIn(userId, orgId))
  if (!membership)
    throw new ForbiddenError("You don't have access to this user")
  if (!statuses.includes(membership.status)) {
    throw new ForbiddenError(
      `This membership is ${membership.status.toLowerCase()}`
    )
  }
  return membership
}

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0]

// Every organization keeps at least one active admin. Serializable, so two admins demoting each other at once
// cannot both succeed.
const changeMembership = async (
  membership: { id: number; userId: number; organizationId: number },
  data: { role?: 'ADMIN' | 'MEMBER'; status?: MembershipStatus },
  action: string,
  details: object = {}
) => {
  await db.$transaction(
    async (tx: Tx) => {
      await tx.membership.update({ where: { id: membership.id }, data })
      const admins = await tx.membership.count({
        where: {
          organizationId: membership.organizationId,
          role: 'ADMIN',
          status: 'ACTIVE',
        },
      })
      if (admins === 0) {
        throw new ForbiddenError(
          'An organization must keep at least one active admin'
        )
      }
      await audit(
        action,
        'User',
        membership.userId,
        { organizationId: membership.organizationId, ...data, ...details },
        tx
      )
    },
    { isolationLevel: 'Serializable' }
  )
  return shownIn(membership.userId, membership.organizationId)
}

/** The User row, with its membership fields describing that organization. */
const shownIn = async (userId: number, organizationId: number) => ({
  ...(await db.user.findUnique({ where: { id: userId } })),
  viewedOrganizationId: organizationId,
})

export const users: QueryResolvers['users'] = () => {
  return db.user.findMany()
}

export const usersByOrganization: QueryResolvers['usersByOrganization'] = ({
  organizationId,
}) => {
  if (
    !hasRole('superuser') &&
    organizationId !== context.currentUser.organizationId
  ) {
    throw new ForbiddenError("You don't have access to this organization")
  }

  return db.user
    .findMany({ where: { Membership: { some: { organizationId } } } })
    .then((found) =>
      found.map((u) => ({ ...u, viewedOrganizationId: organizationId }))
    )
}

export const user: QueryResolvers['user'] = async ({ id }) => {
  await assertSelfOrCanManage(id)

  return db.user.findUnique({
    where: { id },
  })
}

export const approveJoinRequest: MutationResolvers['approveJoinRequest'] =
  async ({ userId, role, organizationId }) => {
    const membership = await manageableMembership(userId, organizationId, [
      'PENDING',
    ])

    // Rule 3 (§7b): approval must not move someone mid-work, so note where they work before it
    const before = await db.user.findUnique({
      where: { id: userId },
      include: {
        Membership: {
          orderBy: OLDEST_FIRST,
          include: { Organization: { select: { status: true } } },
        },
      },
    })
    const working = usableMembership(
      before.Membership,
      before.activeOrganizationId
    )

    await db.$transaction(async (tx: Tx) => {
      await tx.membership.update({
        data: { status: 'ACTIVE', role },
        where: { id: membership.id },
      })
      await tx.user.update({
        data: {
          activeOrganizationId:
            working?.organizationId ?? membership.organizationId,
        },
        where: { id: userId },
      })
      await audit(
        'membership.approve',
        'User',
        userId,
        { organizationId: membership.organizationId, role },
        tx
      )
    })
    return shownIn(userId, membership.organizationId)
  }

export const rejectJoinRequest: MutationResolvers['rejectJoinRequest'] =
  async ({ userId, organizationId }) => {
    const membership = await manageableMembership(userId, organizationId, [
      'PENDING',
    ])

    await db.$transaction(async (tx: Tx) => {
      await tx.membership.delete({ where: { id: membership.id } })
      await audit(
        'membership.reject',
        'User',
        userId,
        { organizationId: membership.organizationId },
        tx
      )
    })
    return shownIn(userId, membership.organizationId)
  }

export const setMemberRole: MutationResolvers['setMemberRole'] = async ({
  userId,
  role,
  organizationId,
}) => {
  if (userId === context.currentUser.dbUserId) {
    throw new ForbiddenError('You cannot change your own role')
  }
  const membership = await manageableMembership(userId, organizationId, [
    'ACTIVE',
  ])

  return changeMembership(membership, { role }, 'membership.setRole', {
    from: membership.role,
  })
}

export const deactivateMember: MutationResolvers['deactivateMember'] = async ({
  userId,
  organizationId,
}) => {
  const membership = await manageableMembership(userId, organizationId, [
    'ACTIVE',
  ])

  return changeMembership(
    membership,
    { status: 'INACTIVE' },
    'membership.deactivate'
  )
}

export const reactivateMember: MutationResolvers['reactivateMember'] = async ({
  userId,
  organizationId,
}) => {
  const membership = await manageableMembership(userId, organizationId, [
    'INACTIVE',
  ])

  return changeMembership(
    membership,
    { status: 'ACTIVE' },
    'membership.reactivate'
  )
}

const PROFILE_FIELDS = [
  'firstName',
  'lastName',
  'homeAddress',
  'workAddress',
  'homeLatitude',
  'homeLongitude',
  'workLatitude',
  'workLongitude',
] as const

// Only the fields of UpdateMyProfileInput, even if a caller sends more: bank details, membership and identity are not profile data
export const updateMyProfile: MutationResolvers['updateMyProfile'] = ({
  input,
}) =>
  db.user.update({
    data: Object.fromEntries(
      PROFILE_FIELDS.filter((f) => f in input).map((f) => [f, input[f]])
    ),
    where: { id: me().dbUserId },
  })

// Users manage their own bank details from their profile page.
export const updateMyBankAccount: MutationResolvers['updateMyBankAccount'] =
  async ({ input }, { context }) => {
    const userId = (context.currentUser as CurrentUser).dbUserId
    if (!userId) {
      throw new Error('No user is linked to the current session')
    }

    const orNull = (value?: string | null) =>
      value === '' || value === undefined ? null : value

    return db.user.update({
      data: {
        bankAccount: orNull(input.bankAccount),
        iban: orNull(input.iban),
        swiftBic: orNull(input.swiftBic),
        internationalAccountName: orNull(input.internationalAccountName),
        internationalBankAddress: orNull(input.internationalBankAddress),
      },
      where: { id: userId },
    })
  }

// Admins remove someone from their organization with deactivateMember; deleting a user is for superusers
export const deleteUser: MutationResolvers['deleteUser'] = async ({ id }) => {
  requireSuperuser()

  return db.user.delete({
    where: { id },
  })
}

// Payment details and home address: the user themself, or an admin of an organization where they are active (to pay out).
const canSeePrivate = async (root: { id: number }) =>
  root.id === context.currentUser?.dbUserId ||
  (isOrgAdmin(context.currentUser.organizationId) &&
    (await rowMembership(root, context.currentUser.organizationId))?.status ===
      'ACTIVE')

const PRIVATE_FIELDS = [
  'bankAccount',
  'iban',
  'swiftBic',
  'internationalAccountName',
  'internationalBankAddress',
  'homeAddress',
  'homeLatitude',
  'homeLongitude',
] as const

const privateFields = Object.fromEntries(
  PRIVATE_FIELDS.map((f) => [
    f,
    async (_obj, { root }) => ((await canSeePrivate(root)) ? root[f] : null),
  ])
)

export const User: UserRelationResolvers = {
  ...privateFields,
  // Membership fields describe the user in the organization they are shown in (null if they are not in it)
  organizationId: async (_obj, { root }) =>
    (await shownMembership(root))?.organizationId ?? null,
  status: async (_obj, { root }) =>
    (await shownMembership(root))?.status ?? null,
  role: async (_obj, { root }) => (await shownMembership(root))?.role ?? null,
  organization: async (_obj, { root }) => {
    const m = await shownMembership(root)
    return m && db.organization.findUnique({ where: { id: m.organizationId } })
  },
  expenses: (_obj, { root }) => {
    return db.user
      .findUnique({ where: { id: root?.id } })
      .Expense({ where: readableByMe('expense') }) as unknown as Promise<
      // totalCo2Emissions is computed by the Expense field resolver
      ResolversTypes['Expense'][]
    >
  },
  trips: (_obj, { root }) => {
    return db.user
      .findUnique({ where: { id: root?.id } })
      .Trip({ where: readableByMe('trip') })
  },
}
