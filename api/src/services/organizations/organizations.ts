import { Prisma } from '@prisma/client'

import { ForbiddenError, UserInputError } from '@redwoodjs/graphql-server'

import type {
  QueryResolvers,
  MutationResolvers,
  OrganizationRelationResolvers,
} from 'types/graphql'

import { requireAuth } from 'src/lib/auth'
import { audit, me } from 'src/lib/authz'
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

export const organizations: QueryResolvers['organizations'] = () => {
  return db.organization.findMany()
}

export const organization: QueryResolvers['organization'] = async ({ id }) => {
  const u = me()
  const org = await db.organization.findUnique({ where: { id } })
  if (!org || (!u.isSuperuser && id !== u.organizationId)) {
    throw new ForbiddenError('Not found')
  }
  return org
}

const requireSuperuser = () => requireAuth({ roles: 'superuser' })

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
    return db.organization.findUnique({ where: { id: root?.id } }).User()
  },
  suppliers: (_obj, { root }) => {
    return db.organization.findUnique({ where: { id: root?.id } }).Supplier()
  },
}
