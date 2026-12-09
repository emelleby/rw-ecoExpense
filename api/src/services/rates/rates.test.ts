import { ForbiddenError } from '@redwoodjs/graphql-server'

import { signInAs } from '../../lib/authz.testHelpers'

import {
  rates,
  rate,
  ratesByCustomer,
  createRate,
  updateRate,
  deleteRate,
  Rate,
} from './rates'

describe('access', () => {
  scenario('authz', 'a member sees the rates of their organization', async (s) => {
    signInAs(s.user.memberA1)

    expect((await rates()).map((r) => r.id)).toEqual([s.rate.A.id])
  })

  scenario('authz', 'a user from another organization cannot read a rate', async (s) => {
    signInAs(s.user.memberB)

    await expect(rate({ id: s.rate.A.id })).rejects.toThrow(ForbiddenError)
    await expect(
      ratesByCustomer({ customerId: s.customer.A.id })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'a user from another organization cannot change a rate', async (s) => {
    signInAs(s.user.adminB)

    await expect(
      updateRate({ id: s.rate.A.id, input: { rateAmount: 1 } })
    ).rejects.toThrow(ForbiddenError)
    await expect(deleteRate({ id: s.rate.A.id })).rejects.toThrow(ForbiddenError)
    signInAs(s.user.memberA1)
    expect(Number((await rate({ id: s.rate.A.id })).rateAmount)).toEqual(1000)
  })

  scenario('authz', "a member cannot put a rate on another organization's customer", async (s) => {
    signInAs(s.user.memberA1)

    await expect(
      createRate({
        input: { customerId: s.customer.B.id, rateType: 'HOURLY', rateAmount: 1 },
      })
    ).rejects.toThrow(ForbiddenError)
    await expect(
      updateRate({ id: s.rate.A.id, input: { customerId: s.customer.B.id } })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'a pending user cannot list rates', async (s) => {
    signInAs(s.user.pendingA)

    await expect(async () => rates()).rejects.toThrow(
      'Your membership is not active'
    )
  })

  scenario('authz', 'a member can add a rate for their own customer', async (s) => {
    signInAs(s.user.memberA1)

    const created = await createRate({
      input: { customerId: s.customer.A.id, rateType: 'DAILY', rateAmount: 5 },
    })

    expect(
      (await ratesByCustomer({ customerId: s.customer.A.id })).map((r) => r.id)
    ).toContain(created.id)
  })

  scenario('authz', 'a rate shows a member only their own work entries', async (s) => {
    signInAs(s.user.memberA2)

    expect(await Rate.workEntries({}, { root: s.rate.A } as never)).toEqual([])
  })

  // <slices>
})
