import type {
  QueryResolvers,
  MutationResolvers,
  UserRelationResolvers,
} from 'types/graphql'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { hasRole } from 'src/lib/auth'
import { isOrgAdmin, readableByMe } from 'src/lib/authz'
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

const rowMembership = (root: { id: number }, organizationId?: number | null) => {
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

// Admins act in their active organization; superusers may name any organization
export const updateUserStatus: MutationResolvers['updateUserStatus'] = async ({
  id,
  organizationId = context.currentUser.organizationId,
}) => {
  const allowed =
    hasRole('superuser') ||
    (hasRole('admin') && organizationId === context.currentUser.organizationId)
  const membership = allowed && (await membershipIn(id, organizationId))
  if (!membership) throw new ForbiddenError("You don't have access to this user")

  // Rule 3 (§7b): approval must not move someone mid-work, so note where they work before it
  const before = await db.user.findUnique({
    where: { id },
    include: {
      Membership: {
        orderBy: OLDEST_FIRST,
        include: { Organization: { select: { status: true } } },
      },
    },
  })
  const working = usableMembership(before.Membership, before.activeOrganizationId)

  // Join requests carry no role; approval makes them a member, an existing role is kept
  await db.membership.update({
    data: { status: 'ACTIVE', role: membership.role ?? 'MEMBER' },
    where: { id: membership.id },
  })

  const user = await db.user.update({
    data: {
      activeOrganizationId:
        working?.organizationId ?? membership.organizationId,
    },
    where: { id },
  })
  return { ...user, viewedOrganizationId: membership.organizationId }
}

export const updateUser: MutationResolvers['updateUser'] = async ({
  id,
  input,
}) => {
  await assertSelfOrCanManage(id)
  // A join request lets an admin see who is asking, not change them
  if (
    id !== context.currentUser.dbUserId &&
    !hasRole('superuser') &&
    (await membershipHere(id)).status !== 'ACTIVE'
  ) {
    throw new ForbiddenError("You don't have access to this user")
  }

  // Bank details have their own mutation; membership fields are not profile data
  const {
    bankAccount: _bankAccount,
    iban: _iban,
    swiftBic: _swiftBic,
    internationalAccountName: _internationalAccountName,
    internationalBankAddress: _internationalBankAddress,
    status: _status,
    organizationId: _organizationId,
    clerkId: _clerkId,
    ...profile
  } = input

  return db.user.update({
    data: profile,
    where: { id },
  })
}

// Users manage their own bank details from their profile page.
export const updateMyBankAccount: MutationResolvers['updateMyBankAccount'] =
  async ({ input }, { context }) => {
    const userId = context.currentUser.dbUserId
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

export const deleteUser: MutationResolvers['deleteUser'] = async ({ id }) => {
  await assertCanManage(id)

  // An admin removes the user from their own organization only; the user may belong to others
  if (!hasRole('superuser')) {
    await db.membership.delete({ where: { id: (await membershipHere(id)).id } })
    return db.user.findUnique({ where: { id } })
  }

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
  organization: async (_obj, { root }) => {
    const m = await shownMembership(root)
    return m && db.organization.findUnique({ where: { id: m.organizationId } })
  },
  expenses: (_obj, { root }) => {
    return db.user
      .findUnique({ where: { id: root?.id } })
      .Expense({ where: readableByMe('expense') })
  },
  trips: (_obj, { root }) => {
    return db.user
      .findUnique({ where: { id: root?.id } })
      .Trip({ where: readableByMe('trip') })
  },
}
