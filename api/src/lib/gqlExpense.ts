import type { Expense } from '@prisma/client'
import type { ResolversTypes } from 'types/graphql'

/**
 * The GraphQL `Expense` type has `totalCo2Emissions`, which only exists in the
 * SDL: the `Expense.totalCo2Emissions` field resolver computes it from the
 * scope fields. Prisma rows don't carry it, so the generated resolver types
 * reject them. This is the one place that bridges the two. It only accepts
 * Prisma `Expense` rows, so returning anything else is still a type error.
 */
export type GqlExpense = ResolversTypes['Expense']

export const asGqlExpense = <T extends Expense>(row: T) =>
  row as unknown as GqlExpense

// The list passes through unchanged (a relation lookup can also yield null)
export const asGqlExpenses = async <T extends Expense>(rows: Promise<T[]>) =>
  (await rows) as unknown as GqlExpense[]
