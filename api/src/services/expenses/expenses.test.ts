import { Prisma } from '@prisma/client'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { signInAs } from '../../lib/authz.testHelpers'

import {
  expenses,
  expense,
  createExpense,
  updateExpense,
  deleteExpense,
} from './expenses'
import type { StandardScenario } from './expenses.scenarios'

const signIn = (scenario) => mockCurrentUser({ dbUserId: scenario.user.one.id })

describe('expenses', () => {
  scenario('returns all expenses', async (scenario: StandardScenario) => {
    signIn(scenario)

    const result = await expenses()

    expect(result.length).toEqual(4)
  })

  scenario('returns a single expense', async (scenario: StandardScenario) => {
    signIn(scenario)

    const result = await expense({ id: scenario.expense.one.id })

    expect(result).toMatchObject(scenario.expense.one)
  })

  scenario('creates a expense', async (scenario: StandardScenario) => {
    signIn(scenario)

    const result = await createExpense({
      input: {
        categoryId: scenario.expense.two.categoryId,
        amount: 123.45,
        currency: 'NOK',
        nokAmount: 123.45,
        tripId: scenario.expense.two.tripId,
      },
    })

    expect(result.amount).toEqual(new Prisma.Decimal(123.45))
    expect(result.tripId).toEqual(scenario.expense.two.tripId)
    expect(result.userId).toEqual(scenario.expense.two.userId)
  })

  describe('trip status restrictions', () => {
    scenario(
      'prevents updating an expense on a PENDING trip',
      async (scenario: StandardScenario) => {
        signIn(scenario)

        const result = await updateExpense({
          id: scenario.expense.withPendingTrip.id,
          input: { amount: 9999 },
        })

        expect(result).toMatchObject({
          __typename: 'ExpenseValidationError',
          message: 'Cannot modify expenses for trips that are pending',
        })
      }
    )

    scenario(
      'prevents deleting an expense on a REIMBURSED trip',
      async (scenario: StandardScenario) => {
        signIn(scenario)

        const result = await deleteExpense({
          id: scenario.expense.withReimbursedTrip.id,
        })

        expect(result).toMatchObject({
          __typename: 'ExpenseValidationError',
          message: 'Cannot modify expenses for trips that are reimbursed',
        })
      }
    )

    scenario(
      'allows updating an expense on a NOT_REQUESTED trip',
      async (scenario: StandardScenario) => {
        signIn(scenario)

        const result = await updateExpense({
          id: scenario.expense.one.id,
          input: { amount: 7777 },
        })

        expect(result).toMatchObject({
          __typename: 'Expense',
          amount: new Prisma.Decimal(7777),
        })
      }
    )

    scenario(
      'allows deleting an expense on a NOT_REQUESTED trip',
      async (scenario: StandardScenario) => {
        signIn(scenario)

        const result = await deleteExpense({ id: scenario.expense.two.id })

        expect(result).toMatchObject({
          __typename: 'Expense',
          id: scenario.expense.two.id,
        })
      }
    )
  })
})

describe('access', () => {
  scenario('authz', "a member cannot read another member's expense", async (s) => {
    signInAs(s.user.memberA2, ['member'])

    expect(await expense({ id: s.expense.draftA1.id })).toEqual(null)
  })

  scenario('authz', "a member cannot add an expense to another member's trip", async (s) => {
    signInAs(s.user.memberA2, ['member'])

    await expect(
      createExpense({
        input: {
          categoryId: s.expenseCategory.travel.id,
          amount: 1,
          currency: 'NOK',
          nokAmount: 1,
          tripId: s.trip.draftA1.id,
        } as never,
      })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', "a member cannot update another member's expense", async (s) => {
    signInAs(s.user.memberA2, ['member'])

    await expect(
      updateExpense({ id: s.expense.draftA1.id, input: { amount: 1 } })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', "a member cannot delete another member's expense", async (s) => {
    signInAs(s.user.memberA2, ['member'])

    await expect(
      deleteExpense({ id: s.expense.draftA1.id })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', "a member cannot move their expense onto another member's trip", async (s) => {
    signInAs(s.user.memberA1, ['member'])

    await expect(
      updateExpense({
        id: s.expense.draftA1.id,
        input: { tripId: s.trip.draftB.id },
      })
    ).rejects.toThrow(ForbiddenError)
  })

  // <slices>
})
