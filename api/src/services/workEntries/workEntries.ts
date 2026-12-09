import type {
  QueryResolvers,
  MutationResolvers,
  WorkEntryRelationResolvers,
} from 'types/graphql'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import {
  assertRateInMyOrg,
  me,
  readableByMe,
  writableByMe,
} from 'src/lib/authz'
import { db } from 'src/lib/db'

export const workEntries: QueryResolvers['workEntries'] = () => {
  return db.workEntry.findMany({ where: readableByMe('workEntry') })
}

export const workEntriesByUser: QueryResolvers['workEntriesByUser'] = () => {
  return db.workEntry.findMany({ where: writableByMe('workEntry') })
}

const findWorkEntry = async (id: number, where: object) => {
  const entry = await db.workEntry.findFirst({ where: { id, ...where } })
  if (!entry) throw new ForbiddenError('Not found')
  return entry
}

export const workEntry: QueryResolvers['workEntry'] = ({ id }) =>
  findWorkEntry(id, readableByMe('workEntry'))

export const createWorkEntry: MutationResolvers['createWorkEntry'] = async ({
  input,
}) => {
  await assertRateInMyOrg(input.rateId)

  return db.workEntry.create({ data: { ...input, userId: me().dbUserId } })
}

export const updateWorkEntry: MutationResolvers['updateWorkEntry'] = async ({
  id,
  input,
}) => {
  const { userId } = await findWorkEntry(id, writableByMe('workEntry'))
  if (input.rateId) await assertRateInMyOrg(input.rateId)

  return db.workEntry.update({ data: { ...input, userId }, where: { id } })
}

export const deleteWorkEntry: MutationResolvers['deleteWorkEntry'] = async ({
  id,
}) => {
  await findWorkEntry(id, writableByMe('workEntry'))

  return db.workEntry.delete({ where: { id } })
}

export const WorkEntry: WorkEntryRelationResolvers = {
  user: (_obj, { root }) => {
    return db.workEntry.findUnique({ where: { id: root?.id } }).user()
  },
  rate: (_obj, { root }) => {
    return db.workEntry.findUnique({ where: { id: root?.id } }).rate()
  },
}
