import type {
  QueryResolvers,
  MutationResolvers,
  ProjectRelationResolvers,
  ResolversTypes,
} from 'types/graphql'

import { assertProjectInMyOrg, me, readableByMe } from 'src/lib/authz'
import { db } from 'src/lib/db'

export const projects: QueryResolvers['projects'] = ({
  take,
}: {
  take?: number
}) => {
  return db.project.findMany({
    where: { organizationId: me().organizationId },
    include: {
      createdBy: true,
    },
    take: take || undefined,
    orderBy: {
      id: 'desc',
    },
  })
}

export const project: QueryResolvers['project'] = ({ id }) =>
  assertProjectInMyOrg(id)

export const createProject: MutationResolvers['createProject'] = ({
  input,
}) => {
  const u = me()

  return db.project.create({
    data: {
      ...input,
      organizationId: u.organizationId,
      createdById: u.dbUserId,
    },
  })
}

export const updateProject: MutationResolvers['updateProject'] = async ({
  id,
  input,
}) => {
  const { organizationId } = await assertProjectInMyOrg(id)

  return db.project.update({
    data: { ...input, organizationId },
    where: { id },
  })
}

export const deleteProject: MutationResolvers['deleteProject'] = async ({
  id,
}) => {
  await assertProjectInMyOrg(id)

  return db.project.delete({ where: { id } })
}

export const Project: ProjectRelationResolvers = {
  organization: (_obj, { root }) => {
    return db.project.findUnique({ where: { id: root?.id } }).Organization()
  },
  createdBy: (_obj, { root }) => {
    return db.project.findUnique({ where: { id: root?.id } }).createdBy()
  },
  expenses: (_obj, { root }) => {
    return db.project
      .findUnique({ where: { id: root?.id } })
      .Expense({ where: readableByMe('expense') }) as unknown as Promise<
      // totalCo2Emissions is computed by the Expense field resolver
      ResolversTypes['Expense'][]
    >
  },
  trips: (_obj, { root }) => {
    return db.project
      .findUnique({ where: { id: root?.id } })
      .Trip({ where: readableByMe('trip') })
  },
}
