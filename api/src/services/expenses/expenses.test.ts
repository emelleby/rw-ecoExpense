jest.mock('src/lib/storage', () => {
  const file = {
    copy: jest.fn(async () => [{}]),
    delete: jest.fn(async () => [{}]),
  }
  return {
    storage: { bucket: () => ({ file: () => file }) },
    bucketName: 'ecoexpense-receipts',
  }
})

import { Prisma } from '@prisma/client'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { db } from 'src/lib/db'

import { withoutPromiseTypes, signInAs } from '../../lib/authz.testHelpers'

import {
  expenses,
  expense,
  createExpense,
  updateExpense,
  deleteExpense,
} from './expenses'

const newExpense = (tripId: number, categoryId: number) =>
  ({
    categoryId,
    amount: 123.45,
    currency: 'NOK',
    nokAmount: 123.45,
    tripId,
  }) as never

describe('expenses', () => {
  scenario('authz', 'returns all my expenses', async (s) => {
    signInAs(s.user.memberA1)

    const result = await expenses()

    expect(
      withoutPromiseTypes(result)
        .map((e) => e.id)
        .sort()
    ).toEqual([s.expense.draftA1.id, s.expense.pendingA1.id].sort())
  })

  scenario('authz', 'returns a single expense', async (s) => {
    signInAs(s.user.memberA1)

    const result = await expense({ id: s.expense.draftA1.id })

    expect(result.id).toEqual(s.expense.draftA1.id)
  })

  scenario('authz', 'creates a expense', async (s) => {
    signInAs(s.user.memberA1)

    const result = await createExpense({
      input: newExpense(s.trip.draftA1.id, s.expenseCategory.travel.id),
    })

    expect(result.amount).toEqual(new Prisma.Decimal(123.45))
    expect(result.tripId).toEqual(s.trip.draftA1.id)
    expect(result.userId).toEqual(s.user.memberA1.id)
  })

  describe('trip status restrictions', () => {
    scenario(
      'authz',
      'prevents updating an expense on a PENDING trip',
      async (s) => {
        signInAs(s.user.memberA1)

        await expect(
          updateExpense({ id: s.expense.pendingA1.id, input: { amount: 9999 } })
        ).rejects.toThrow('Cannot modify a trip that is pending')
      }
    )

    scenario(
      'authz',
      'prevents deleting an expense on a REIMBURSED trip',
      async (s) => {
        await db.trip.update({
          where: { id: s.trip.pendingA1.id },
          data: { reimbursementStatus: 'REIMBURSED' },
        })
        signInAs(s.user.memberA1)

        await expect(
          deleteExpense({ id: s.expense.pendingA1.id })
        ).rejects.toThrow('Cannot modify a trip that is reimbursed')
      }
    )

    scenario(
      'authz',
      'allows updating an expense on a NOT_REQUESTED trip',
      async (s) => {
        signInAs(s.user.memberA1)

        const result = await updateExpense({
          id: s.expense.draftA1.id,
          input: { amount: 7777 },
        })

        expect(result).toMatchObject({
          __typename: 'Expense',
          amount: new Prisma.Decimal(7777),
        })
      }
    )

    scenario(
      'authz',
      'allows deleting an expense on a NOT_REQUESTED trip',
      async (s) => {
        signInAs(s.user.memberA1)
        const created = await createExpense({
          input: newExpense(s.trip.draftA1.id, s.expenseCategory.travel.id),
        })

        const result = await deleteExpense({ id: created.id })

        expect(result).toMatchObject({ __typename: 'Expense', id: created.id })
      }
    )
  })
})

describe('access', () => {
  scenario(
    'authz',
    "a member cannot read another member's expense",
    async (s) => {
      signInAs(s.user.memberA2)

      await expect(expense({ id: s.expense.draftA1.id })).rejects.toThrow(
        ForbiddenError
      )
    }
  )

  scenario(
    'authz',
    "a member cannot add an expense to another member's trip",
    async (s) => {
      signInAs(s.user.memberA2)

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
    }
  )

  scenario(
    'authz',
    "a member cannot update another member's expense",
    async (s) => {
      signInAs(s.user.memberA2)

      await expect(
        updateExpense({ id: s.expense.draftA1.id, input: { amount: 1 } })
      ).rejects.toThrow(ForbiddenError)
    }
  )

  scenario(
    'authz',
    "a member cannot delete another member's expense",
    async (s) => {
      signInAs(s.user.memberA2)

      await expect(deleteExpense({ id: s.expense.draftA1.id })).rejects.toThrow(
        ForbiddenError
      )
    }
  )

  scenario(
    'authz',
    "a member cannot move their expense onto another member's trip",
    async (s) => {
      signInAs(s.user.memberA1)

      await expect(
        updateExpense({
          id: s.expense.draftA1.id,
          input: { tripId: s.trip.draftB.id },
        })
      ).rejects.toThrow(ForbiddenError)
    }
  )

  scenario('authz', 'a pending user cannot list expenses', async (s) => {
    signInAs(s.user.pendingA)

    await expect(async () => expenses()).rejects.toThrow(
      'Your membership is not active'
    )
  })

  scenario(
    'authz',
    "an admin can read a member's expense in their organization",
    async (s) => {
      signInAs(s.user.adminA)

      expect((await expense({ id: s.expense.draftA1.id })).id).toEqual(
        s.expense.draftA1.id
      )
    }
  )

  scenario(
    'authz',
    'a user from another organization cannot read an expense',
    async (s) => {
      signInAs(s.user.adminB)

      await expect(expense({ id: s.expense.draftA1.id })).rejects.toThrow(
        ForbiddenError
      )
    }
  )

  scenario(
    'authz',
    'the owner cannot add an expense to a trip waiting for approval',
    async (s) => {
      signInAs(s.user.memberA1)

      await expect(
        createExpense({
          input: newExpense(s.trip.pendingA1.id, s.expenseCategory.travel.id),
        })
      ).rejects.toThrow('Cannot modify a trip that is pending')
    }
  )

  scenario(
    'authz',
    'a new expense always belongs to the signed-in user',
    async (s) => {
      signInAs(s.user.memberA1)

      const result = await createExpense({
        input: {
          ...(newExpense(
            s.trip.draftA1.id,
            s.expenseCategory.travel.id
          ) as object),
          userId: s.user.memberA2.id,
        } as never,
      })

      expect(result.userId).toEqual(s.user.memberA1.id)
    }
  )

  scenario(
    'authz',
    'the owner cannot change an expense once the money was received',
    async (s) => {
      await db.trip.update({
        where: { id: s.trip.pendingA1.id },
        data: { reimbursementStatus: 'RECEIVED' },
      })
      signInAs(s.user.memberA1)

      await expect(
        updateExpense({ id: s.expense.pendingA1.id, input: { amount: 1 } })
      ).rejects.toThrow('Cannot modify a trip that is received')
    }
  )

  scenario(
    'authz',
    'a user from another organization cannot change or delete an expense',
    async (s) => {
      signInAs(s.user.memberB)

      await expect(
        updateExpense({ id: s.expense.draftA1.id, input: { amount: 1 } })
      ).rejects.toThrow(ForbiddenError)
      await expect(deleteExpense({ id: s.expense.draftA1.id })).rejects.toThrow(
        ForbiddenError
      )
    }
  )

  scenario('authz', "an admin cannot update a member's expense", async (s) => {
    signInAs(s.user.adminA)

    await expect(
      updateExpense({ id: s.expense.draftA1.id, input: { amount: 1 } })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', "an admin cannot delete a member's expense", async (s) => {
    signInAs(s.user.adminA)

    await expect(deleteExpense({ id: s.expense.draftA1.id })).rejects.toThrow(
      ForbiddenError
    )

    signInAs(s.user.memberA1)
    expect((await expense({ id: s.expense.draftA1.id })).id).toEqual(
      s.expense.draftA1.id
    )
  })

  scenario(
    'authz',
    'the owner can change an expense on a rejected trip',
    async (s) => {
      await db.trip.update({
        where: { id: s.trip.pendingA1.id },
        data: { reimbursementStatus: 'REJECTED' },
      })
      signInAs(s.user.memberA1)

      const result = await updateExpense({
        id: s.expense.pendingA1.id,
        input: { amount: 55 },
      })

      expect(result).toMatchObject({ amount: new Prisma.Decimal(55) })
    }
  )

  scenario(
    'authz',
    'the owner cannot move an expense onto their own trip that is waiting for approval',
    async (s) => {
      signInAs(s.user.memberA1)

      await expect(
        updateExpense({
          id: s.expense.draftA1.id,
          input: { tripId: s.trip.pendingA1.id },
        })
      ).rejects.toThrow('Cannot modify a trip that is pending')
    }
  )

  scenario(
    'authz',
    "a member cannot attach another receipt's file to their expense",
    async (s) => {
      signInAs(s.user.memberB)
      const a1File = {
        url: 'https://storage.googleapis.com/ecoexpense-receipts/receipts/a1.pdf',
        fileName: 'a1.pdf',
        fileType: 'application/pdf',
      }

      await expect(
        createExpense({
          input: {
            ...(newExpense(
              s.trip.draftB.id,
              s.expenseCategory.travel.id
            ) as object),
            receipt: a1File,
          } as never,
        })
      ).rejects.toThrow(ForbiddenError)
      await expect(
        updateExpense({ id: s.expense.draftB.id, input: { receipt: a1File } })
      ).rejects.toThrow(ForbiddenError)
    }
  )

  scenario(
    'authz',
    'the owner keeps their receipt when editing an expense',
    async (s) => {
      signInAs(s.user.memberA1)

      const result = await updateExpense({
        id: s.expense.draftA1.id,
        input: {
          amount: 5,
          receipt: {
            url: 'https://storage.googleapis.com/ecoexpense-receipts/receipts/a1.pdf',
            fileName: 'a1.pdf',
            fileType: 'application/pdf',
          },
        },
      })

      expect(result).toMatchObject({ amount: new Prisma.Decimal(5) })
    }
  )

  scenario(
    'authz',
    'a fresh upload is stored with the new expense',
    async (s) => {
      signInAs(s.user.memberA1)

      const result = await createExpense({
        input: {
          ...(newExpense(
            s.trip.draftA1.id,
            s.expenseCategory.travel.id
          ) as object),
          receipt: {
            url: 'https://storage.googleapis.com/ecoexpense-receipts/receipts/pending/new.pdf',
            fileName: 'new.pdf',
            fileType: 'application/pdf',
          },
        } as never,
      })

      // The service returns the Prisma row, which carries the `Receipt` relation
      expect(
        (result as unknown as { Receipt: { url: string } }).Receipt.url
      ).toEqual(
        'https://storage.googleapis.com/ecoexpense-receipts/receipts/new.pdf'
      )
    }
  )

  scenario(
    'authz',
    "a member cannot put an expense on another organization's project",
    async (s) => {
      signInAs(s.user.memberA1)

      await expect(
        createExpense({
          input: {
            ...(newExpense(
              s.trip.draftA1.id,
              s.expenseCategory.travel.id
            ) as object),
            projectId: s.project.B.id,
          } as never,
        })
      ).rejects.toThrow(ForbiddenError)
      await expect(
        updateExpense({
          id: s.expense.draftA1.id,
          input: { projectId: s.project.B.id },
        })
      ).rejects.toThrow(ForbiddenError)
    }
  )

  // <slices>
})
