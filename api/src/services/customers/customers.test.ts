import { ForbiddenError } from '@redwoodjs/graphql-server'

import { withoutPromiseTypes, signInAs } from '../../lib/authz.testHelpers'

import {
  customers,
  customersByUser,
  customer,
  createCustomer,
  updateCustomer,
  deleteCustomer,
} from './customers'

describe('access', () => {
  scenario(
    'authz',
    'a member sees the customers of their organization',
    async (s) => {
      signInAs(s.user.memberA1)

      expect(withoutPromiseTypes(await customers()).map((c) => c.name)).toEqual(
        ['Customer A']
      )
      expect(
        withoutPromiseTypes(await customersByUser()).map((c) => c.name)
      ).toEqual(['Customer A'])
    }
  )

  scenario(
    'authz',
    'a user from another organization cannot read a customer',
    async (s) => {
      signInAs(s.user.memberB)

      await expect(customer({ id: s.customer.A.id })).rejects.toThrow(
        ForbiddenError
      )
    }
  )

  scenario(
    'authz',
    'a user from another organization cannot change a customer',
    async (s) => {
      signInAs(s.user.adminB)

      await expect(
        updateCustomer({ id: s.customer.A.id, input: { name: 'Hacked' } })
      ).rejects.toThrow(ForbiddenError)
      await expect(deleteCustomer({ id: s.customer.A.id })).rejects.toThrow(
        ForbiddenError
      )
      signInAs(s.user.memberA1)
      expect((await customer({ id: s.customer.A.id })).name).toEqual(
        'Customer A'
      )
    }
  )

  scenario('authz', 'a pending user cannot list customers', async (s) => {
    signInAs(s.user.pendingA)

    await expect(async () => customers()).rejects.toThrow(
      'Your membership is not active'
    )
  })

  scenario(
    'authz',
    'a new customer always belongs to my organization',
    async (s) => {
      signInAs(s.user.memberA1)

      const result = await createCustomer({
        input: { name: 'New', organizationId: s.organization.B.id } as never,
      })

      expect(result.organizationId).toEqual(s.organization.A.id)
    }
  )

  scenario(
    'authz',
    'a customer cannot be moved to another organization',
    async (s) => {
      signInAs(s.user.memberA1)

      const result = await updateCustomer({
        id: s.customer.A.id,
        input: { organizationId: s.organization.B.id } as never,
      })

      expect(result.organizationId).toEqual(s.organization.A.id)
    }
  )

  // <slices>
})
