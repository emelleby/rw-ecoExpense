import type { ExpenseCategory } from '@prisma/client'

import {
  expenseCategories,
  expenseCategory,
  createExpenseCategory,
  updateExpenseCategory,
  deleteExpenseCategory,
} from './expenseCategories'
import type { StandardScenario } from './expenseCategories.scenarios'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { signInAs } from '../../lib/authz.testHelpers'

// The generated write tests run as a superuser (platform admin).
const asSuperuser = () =>
  signInAs({
    id: 1,
    clerkId: 'clerk_superuser',
    isSuperuser: true,
    Membership: [{ organizationId: 1, role: 'MEMBER', status: 'ACTIVE' }],
  })

// Generated boilerplate tests do not account for all circumstances
// and can fail without adjustments, e.g. Float.
//           Please refer to the RedwoodJS Testing Docs:
//       https://redwoodjs.com/docs/testing#testing-services
// https://redwoodjs.com/docs/testing#jest-expect-type-considerations

describe('expenseCategories', () => {
  scenario(
    'returns all expenseCategories',
    async (scenario: StandardScenario) => {
      const result = await expenseCategories()

      expect(result.length).toEqual(
        Object.keys(scenario.expenseCategory).length
      )
    }
  )

  scenario(
    'returns a single expenseCategory',
    async (scenario: StandardScenario) => {
      const result = await expenseCategory({
        id: scenario.expenseCategory.one.id,
      })

      expect(result).toEqual(scenario.expenseCategory.one)
    }
  )

  scenario('creates a expenseCategory', async () => {
    asSuperuser()
    const result = await createExpenseCategory({
      input: { name: 'String3819123', norName: 'Nor3819123' },
    })

    expect(result.name).toEqual('String3819123')
  })

  scenario('updates a expenseCategory', async (scenario: StandardScenario) => {
    asSuperuser()
    const original = (await expenseCategory({
      id: scenario.expenseCategory.one.id,
    })) as ExpenseCategory
    const result = await updateExpenseCategory({
      id: original.id,
      input: { name: 'String25627552' },
    })

    expect(result.name).toEqual('String25627552')
  })

  scenario('deletes a expenseCategory', async (scenario: StandardScenario) => {
    asSuperuser()
    const original = (await deleteExpenseCategory({
      id: scenario.expenseCategory.one.id,
    })) as ExpenseCategory
    const result = await expenseCategory({ id: original.id })

    expect(result).toEqual(null)
  })
})

describe('access', () => {
  scenario('authz', 'an admin cannot change expense categories', async (s) => {
    signInAs(s.user.adminA)
    const travel = s.expenseCategory.travel

    await expect(
      createExpenseCategory({ input: { name: 'Mine', norName: 'Min' } })
    ).rejects.toThrow(ForbiddenError)
    await expect(
      updateExpenseCategory({ id: travel.id, input: { name: 'Hacked' } })
    ).rejects.toThrow(ForbiddenError)
    await expect(deleteExpenseCategory({ id: travel.id })).rejects.toThrow(
      ForbiddenError
    )
    expect((await expenseCategory({ id: travel.id })).name).toEqual('Travel')
  })

  // <slices>
})
