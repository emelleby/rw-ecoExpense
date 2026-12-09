import type {
  QueryResolvers,
  MutationResolvers,
  SectorRelationResolvers,
} from 'types/graphql'

import { requireSuperuser } from 'src/lib/authz'
import { db } from 'src/lib/db'

export const sectors: QueryResolvers['sectors'] = () => {
  return db.sector.findMany()
}

export const sector: QueryResolvers['sector'] = ({ id }) => {
  return db.sector.findUnique({
    where: { id },
  })
}

export const createSector: MutationResolvers['createSector'] = async ({ input }) => {
  requireSuperuser()

  return db.sector.create({
    data: input,
  })
}

export const updateSector: MutationResolvers['updateSector'] = async ({
  id,
  input,
}) => {
  requireSuperuser()

  return db.sector.update({
    data: input,
    where: { id },
  })
}

export const deleteSector: MutationResolvers['deleteSector'] = async ({ id }) => {
  requireSuperuser()

  return db.sector.delete({
    where: { id },
  })
}

export const Sector: SectorRelationResolvers = {
  expenses: (_obj, { root }) => {
    return db.sector.findUnique({ where: { id: root?.id } }).Expense()
  },
}
