import type {
  QueryResolvers,
  MutationResolvers,
  CustomerRelationResolvers,
} from 'types/graphql'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { me } from 'src/lib/authz'
import { db } from 'src/lib/db'

// Customer belongs to an Organization, not a User — scope to the active organization.
const ownOrg = () => ({ organizationId: me().organizationId })

const assertCustomerInMyOrg = async (id: number) => {
  const customer = await db.customer.findFirst({ where: { id, ...ownOrg() } })
  if (!customer) throw new ForbiddenError('Not found')
  return customer
}

export const customers: QueryResolvers['customers'] = () => {
  return db.customer.findMany({ where: ownOrg() })
}

export const customersByUser: QueryResolvers['customersByUser'] = () => {
  return db.customer.findMany({ where: ownOrg() })
}

export const customer: QueryResolvers['customer'] = ({ id }) =>
  assertCustomerInMyOrg(id)

export const createCustomer: MutationResolvers['createCustomer'] = ({
  input,
}) => {
  return db.customer.create({ data: { ...input, ...ownOrg() } })
}

export const updateCustomer: MutationResolvers['updateCustomer'] = async ({
  id,
  input,
}) => {
  await assertCustomerInMyOrg(id)

  return db.customer.update({ data: { ...input, ...ownOrg() }, where: { id } })
}

export const deleteCustomer: MutationResolvers['deleteCustomer'] = async ({
  id,
}) => {
  await assertCustomerInMyOrg(id)

  return db.customer.delete({ where: { id } })
}

export const Customer: CustomerRelationResolvers = {
  rates: (_obj, { root }) => {
    return db.customer.findUnique({ where: { id: root?.id } }).rates()
  },
}
