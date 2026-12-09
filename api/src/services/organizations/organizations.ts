import { Prisma } from '@prisma/client'

import { ForbiddenError, UserInputError } from '@redwoodjs/graphql-server'

import type {
  QueryResolvers,
  MutationResolvers,
  OrganizationRelationResolvers,
} from 'types/graphql'

import { audit, isOrgAdmin, me, requireSuperuser } from 'src/lib/authz'
import { db } from 'src/lib/db'

const uniqueConstraintMessage = (target: unknown): string => {
  const serialized = JSON.stringify(target ?? '')
  if (serialized.includes('regnr')) {
    return 'An organization with this registration number (regnr) already exists.'
  }
  if (serialized.includes('name')) {
    return 'An organization with this name already exists.'
  }
  return 'An organization with this registration number or name already exists.'
}

export const handleUniqueConstraintError =(error: unknown): never => {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  ) {
    throw new UserInputError(uniqueConstraintMessage(error.meta?.target))
  }
  throw error as Error
}

// Deactivated organizations are listed for superusers only, who delete them
export const organizations: QueryResolvers['organizations'] = () => {
  return db.organization.findMany({
    where: context.currentUser?.isSuperuser ? undefined : { status: 'ACTIVE' },
  })
}

export const organization: QueryResolvers['organization'] = async ({ id }) => {
  const u = me()
  const org = await db.organization.findUnique({ where: { id } })
  if (!org || (!u.isSuperuser && id !== u.organizationId)) {
    throw new ForbiddenError('Not found')
  }
  return org
}

export const createOrganization: MutationResolvers['createOrganization'] = async ({
  input,
}) => {
  requireSuperuser()

  return db.organization
    .create({
      data: input,
    })
    .catch(handleUniqueConstraintError)
}

export const updateOrganization: MutationResolvers['updateOrganization'] = async ({
  id,
  input,
}) => {
  requireSuperuser()

  return db.organization
    .update({
      data: input,
      where: { id },
    })
    .catch(handleUniqueConstraintError)
}

/** The caller's active organization, if they are an active admin there. */
const myOrganizationId = () => {
  const u = me()
  if (!isOrgAdmin(u.organizationId)) {
    throw new ForbiddenError("You don't have access to do that.")
  }
  return u.organizationId
}

export const updateMyOrganization: MutationResolvers['updateMyOrganization'] =
  async ({ input }) => {
    const id = myOrganizationId()

    const updated = await db.organization
      .update({ data: input, where: { id } })
      .catch(handleUniqueConstraintError)
    await audit('organization.update', 'Organization', id, input)
    return updated
  }

export const deactivateMyOrganization: MutationResolvers['deactivateMyOrganization'] =
  async ({ confirmName }) => {
    const id = myOrganizationId()

    const organization = await db.organization.findUnique({ where: { id } })
    if (confirmName.trim() !== organization.name) {
      throw new UserInputError(
        'Type the name of the organization exactly to confirm'
      )
    }

    // Nothing is deleted here: everyone loses access at once, and a superuser purges it later
    const deactivated = await db.organization.update({
      data: { status: 'INACTIVE', deactivatedAt: new Date() },
      where: { id },
    })
    await audit('organization.deactivate', 'Organization', id, {
      name: organization.name,
    })
    return deactivated
  }

export const deleteOrganization: MutationResolvers['deleteOrganization'] =
  async ({ id }) => {
    requireSuperuser()

    const deleted = await db.organization.delete({ where: { id } })
    await audit('organization.delete', 'Organization', id, { name: deleted.name })
    return deleted
  }

export const Organization: OrganizationRelationResolvers = {
  // Members of an organization are visible to its admins and to superusers only.
  users: (_obj, { root }) => {
    const u = context.currentUser
    const isAdminHere =
      u?.status === 'ACTIVE' && u.role === 'ADMIN' && u.organizationId === root?.id
    if (!u?.isSuperuser && !isAdminHere) {
      return []
    }
    return db.user.findMany({
      where: { Membership: { some: { organizationId: root?.id } } },
    })
  },
  suppliers: (_obj, { root }) => {
    return db.organization.findUnique({ where: { id: root?.id } }).Supplier()
  },
}
