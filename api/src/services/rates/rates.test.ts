import { ForbiddenError } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'

import { withoutPromiseTypes, signInAs } from '../../lib/authz.testHelpers'
import { workEntries } from '../workEntries/workEntries'

import {
  rates,
  rate,
  ratesByCustomer,
  createRate,
  updateRate,
  deleteRate,
  Rate,
} from './rates'

// No API creates user-owned rates, so they are put in the database directly
const userRate = (userId: number) =>
  db.rate.create({ data: { rateType: 'HOURLY', rateAmount: 500, userId } })

describe('access', () => {
  scenario(
    'authz',
    'a member cannot see a rate owned by a user who only asked to join their organization',
    async (s) => {
      const { id } = await userRate(s.user.pendingA.id)
      signInAs(s.user.memberA1)

      expect(withoutPromiseTypes(await rates()).map((r) => r.id)).toEqual([
        s.rate.A.id,
      ])
      await expect(rate({ id })).rejects.toThrow(ForbiddenError)
    }
  )

  scenario(
    'authz',
    'an admin cannot read work entries another organization owns through a user rate',
    async (s) => {
      const { id: rateId } = await userRate(s.user.multi.id)
      await db.workEntry.create({
        data: {
          userId: s.user.memberB.id,
          rateId,
          projectId: s.project.B.id,
          date: '2024-11-19T00:00:00.000Z',
          duration: 1,
          description: 'Org B work',
        },
      })
      signInAs(s.user.adminA)

      expect(withoutPromiseTypes(await workEntries()).map((w) => w.id)).toEqual(
        [s.workEntry.A1.id]
      )
    }
  )

  scenario(
    'authz',
    'a member sees the rates of their organization',
    async (s) => {
      signInAs(s.user.memberA1)

      expect(withoutPromiseTypes(await rates()).map((r) => r.id)).toEqual([
        s.rate.A.id,
      ])
    }
  )

  scenario(
    'authz',
    'a user from another organization cannot read a rate',
    async (s) => {
      signInAs(s.user.memberB)

      await expect(rate({ id: s.rate.A.id })).rejects.toThrow(ForbiddenError)
      await expect(
        ratesByCustomer({ customerId: s.customer.A.id })
      ).rejects.toThrow(ForbiddenError)
    }
  )

  scenario(
    'authz',
    'a user from another organization cannot change a rate',
    async (s) => {
      signInAs(s.user.adminB)

      await expect(
        updateRate({ id: s.rate.A.id, input: { rateAmount: 1 } })
      ).rejects.toThrow(ForbiddenError)
      await expect(deleteRate({ id: s.rate.A.id })).rejects.toThrow(
        ForbiddenError
      )
      signInAs(s.user.memberA1)
      expect(Number((await rate({ id: s.rate.A.id })).rateAmount)).toEqual(1000)
    }
  )

  scenario(
    'authz',
    "a member cannot put a rate on another organization's customer",
    async (s) => {
      signInAs(s.user.memberA1)

      await expect(
        createRate({
          input: {
            customerId: s.customer.B.id,
            rateType: 'HOURLY',
            rateAmount: 1,
          },
        })
      ).rejects.toThrow(ForbiddenError)
      await expect(
        updateRate({ id: s.rate.A.id, input: { customerId: s.customer.B.id } })
      ).rejects.toThrow(ForbiddenError)
    }
  )

  scenario('authz', 'a pending user cannot list rates', async (s) => {
    signInAs(s.user.pendingA)

    await expect(async () => rates()).rejects.toThrow(
      'Your membership is not active'
    )
  })

  scenario(
    'authz',
    'a member can add a rate for their own customer',
    async (s) => {
      signInAs(s.user.memberA1)

      const created = await createRate({
        input: {
          customerId: s.customer.A.id,
          rateType: 'DAILY',
          rateAmount: 5,
        },
      })

      expect(
        withoutPromiseTypes(
          await ratesByCustomer({ customerId: s.customer.A.id })
        ).map((r) => r.id)
      ).toContain(created.id)
    }
  )

  scenario(
    'authz',
    'a rate shows a member only their own work entries',
    async (s) => {
      signInAs(s.user.memberA2)

      expect(await Rate.workEntries({}, { root: s.rate.A } as never)).toEqual(
        []
      )
    }
  )

  // <slices>
})
