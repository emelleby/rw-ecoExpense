import type {
  QueryResolvers,
  MutationResolvers,
  RateRelationResolvers,
} from 'types/graphql'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { assertCustomerInMyOrg, me } from 'src/lib/authz'
import { db } from 'src/lib/db'

// A Rate has three optional owners: an organization, a customer or a user.
const inMyOrg = () => {
  const o = me().organizationId
  return {
    OR: [
      { organizationId: o },
      { customer: { organizationId: o } },
      { user: { organizationId: o } },
    ],
  }
}

const assertRateInMyOrg = async (id: number) => {
  const rate = await db.rate.findFirst({ where: { id, ...inMyOrg() } })
  if (!rate) throw new ForbiddenError('Not found')
  return rate
}

export const rates: QueryResolvers['rates'] = () => {
  return db.rate.findMany({ where: inMyOrg() })
}

export const ratesByCustomer: QueryResolvers['ratesByCustomer'] = async ({
  customerId,
}) => {
  await assertCustomerInMyOrg(customerId)

  return db.rate.findMany({ where: { customerId } })
}

export const rate: QueryResolvers['rate'] = ({ id }) => assertRateInMyOrg(id)

export const createRate: MutationResolvers['createRate'] = async ({ input }) => {
  await assertCustomerInMyOrg(input.customerId)

  return db.rate.create({ data: input })
}

export const updateRate: MutationResolvers['updateRate'] = async ({ id, input }) => {
  await assertRateInMyOrg(id)
  if (input.customerId) await assertCustomerInMyOrg(input.customerId)

  return db.rate.update({ data: input, where: { id } })
}

export const deleteRate: MutationResolvers['deleteRate'] = async ({ id }) => {
  await assertRateInMyOrg(id)

  return db.rate.delete({ where: { id } })
}

export const Rate: RateRelationResolvers = {
  customer: (_obj, { root }) => {
    return db.rate.findUnique({ where: { id: root?.id } }).customer()
  },
  workEntries: (_obj, { root }) => {
    return db.rate.findUnique({ where: { id: root?.id } }).workEntries()
  },
}
