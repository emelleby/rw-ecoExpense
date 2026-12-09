import type {
  QueryResolvers,
  MutationResolvers,
  UserRelationResolvers,
} from 'types/graphql'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { hasRole } from 'src/lib/auth'
import { isOrgAdmin, readableByMe } from 'src/lib/authz'
import { db } from 'src/lib/db'

// Superusers manage anyone; admins manage users in their own organization.
const assertCanManage = async (userId: number) => {
  if (hasRole('superuser')) return

  const target = await db.user.findUnique({ where: { id: userId } })
  if (
    !hasRole('admin') ||
    target?.organizationId !== context.currentUser.organizationId
  ) {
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

  return db.user.findMany({
    where: { organizationId },
  })
}

export const user: QueryResolvers['user'] = async ({ id }) => {
  await assertSelfOrCanManage(id)

  return db.user.findUnique({
    where: { id },
  })
}

export const updateUserStatus: MutationResolvers['updateUserStatus'] = async ({
  id,
}) => {
  await assertCanManage(id)

  const { role } = await db.user.findUnique({ where: { id } })
  // Join requests carry no role; approval makes them a member, an existing role is kept
  return db.user.update({
    data: { status: 'ACTIVE', role: role ?? 'MEMBER' },
    where: { id },
  })
}

export const updateUser: MutationResolvers['updateUser'] = async ({
  id,
  input,
}) => {
  await assertSelfOrCanManage(id)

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

  return db.user.delete({
    where: { id },
  })
}

// Payment details and home address: the user themself, or an admin of their organization (to pay out).
const canSeePrivate = (root: { id: number; organizationId: number }) =>
  root.id === context.currentUser?.dbUserId || isOrgAdmin(root.organizationId)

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
    (_obj, { root }) => (canSeePrivate(root) ? root[f] : null),
  ])
)

export const User: UserRelationResolvers = {
  ...privateFields,
  organization: (_obj, { root }) => {
    return db.user.findUnique({ where: { id: root?.id } }).Organization()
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
