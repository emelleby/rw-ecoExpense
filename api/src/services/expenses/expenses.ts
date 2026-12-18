import type {
  QueryResolvers,
  MutationResolvers,
  ExpenseRelationResolvers,
} from 'types/graphql'

import { ForbiddenError } from '@cedarjs/graphql-server'

import {
  assertExpenseEditable,
  assertProjectInMyOrg,
  assertExpenseReadable,
  assertTripEditable,
  me,
  writableByMe,
} from 'src/lib/authz'
import { getConversionRate } from 'src/lib/currency'
import { db } from 'src/lib/db'
import { asGqlExpense, asGqlExpenses } from 'src/lib/gqlExpense'
import { logger } from 'src/lib/logger'
import {
  deleteReceiptObject,
  finalizePendingReceipt,
} from 'src/services/receipts/receipts'

/**
 * Convert an expense into the secondary (reimbursement) currency configured on
 * its trip, if any. Converts straight from the expense's own currency at the
 * expense date — the same quote source the form uses for NOK — so there is no
 * double rounding through NOK, and an expense already in the secondary currency
 * converts at exactly 1.
 *
 * The user never sees this figure while entering an expense; it surfaces only
 * on the trip report and trip summary.
 */
const secondaryCurrencyFields = async (
  tripId: number,
  amount: number,
  currency: string,
  date: Date | string
) => {
  const trip = await db.trip.findUnique({
    where: { id: tripId },
    select: { secondaryCurrency: true },
  })

  // No secondary currency (or it was just cleared) — clear any stale values too.
  if (!trip?.secondaryCurrency) {
    return {
      secondaryCurrency: null,
      secondaryExchangeRate: null,
      secondaryAmount: null,
    }
  }

  const rate = await getConversionRate(
    currency,
    trip.secondaryCurrency,
    new Date(date)
  )

  // Unsupported currency or the rate API is down. Touch nothing rather than
  // blocking the save — an expense must never fail to persist over this.
  if (rate === null) return {}

  return {
    secondaryCurrency: trip.secondaryCurrency,
    secondaryExchangeRate: rate,
    secondaryAmount: Number((Number(amount) * rate).toFixed(2)),
  }
}

/**
 * A receipt URL sent by the client is stored only if it is a fresh upload (moved out of
 * `receipts/pending/` here) or the file this expense already has. Anything else could be
 * another user's file, which deleting the expense would then remove.
 */
const receiptWithStoredUrl = async <T extends { url: string }>(
  receipt: T,
  expenseId?: number
) => {
  // ponytail: finalizePendingReceipt returns the URL unchanged unless it was a real pending upload
  const url = await finalizePendingReceipt(receipt.url)
  if (url !== receipt.url) return { ...receipt, url }

  const current = expenseId
    ? await db.receipt.findUnique({ where: { expenseId } })
    : null
  if (current?.url !== receipt.url) {
    throw new ForbiddenError('Upload the receipt again')
  }
  return receipt
}

export const expenses: QueryResolvers['expenses'] = () => {
  return asGqlExpenses(
    db.expense.findMany({
      where: writableByMe('expense'),
      include: { Receipt: true, Trip: true, category: true },
    })
  )
}

export const expense: QueryResolvers['expense'] = ({ id }) =>
  assertExpenseReadable(id).then(asGqlExpense)

export const createExpense: MutationResolvers['createExpense'] = async ({
  input,
}) => {
  const { receipt, ...expenseData } = input
  await assertTripEditable(expenseData.tripId)
  if (expenseData.projectId) await assertProjectInMyOrg(expenseData.projectId)

  // Move freshly uploaded receipts out of the pending prefix (orphan
  // cleanup) and store the permanent URL
  const receiptData = receipt ? await receiptWithStoredUrl(receipt) : undefined

  const data = {
    ...expenseData,
    ...(await secondaryCurrencyFields(
      expenseData.tripId,
      expenseData.amount,
      expenseData.currency,
      expenseData.date
    )),
    userId: me().dbUserId,
    Receipt: receiptData
      ? {
          create: receiptData, // Use `create` for nested writes
        }
      : undefined,
  }

  logger.debug({
    message: '===== Data being passed to db.expense.create =====',
    data: JSON.stringify(data, null, 2),
    receipt,
    expenseData,
    input,
  })

  return asGqlExpense(
    await db.expense.create({
      data,
      include: {
        Receipt: true,
      },
    })
  )
}

export const updateExpense: MutationResolvers['updateExpense'] = async ({
  id,
  input,
}) => {
  // amount/currency/date are needed to re-convert on a partial update
  const expense = await assertExpenseEditable(id)

  const { receipt, ...expenseData } = input
  if (expenseData.tripId) await assertTripEditable(expenseData.tripId)
  if (expenseData.projectId) await assertProjectInMyOrg(expenseData.projectId)

  const receiptData = receipt
    ? await receiptWithStoredUrl(receipt, id)
    : undefined

  // Fall back to the stored values on a partial update; an expense moved
  // between trips picks up the destination trip's currency.
  const secondary = await secondaryCurrencyFields(
    expenseData.tripId ?? expense.tripId,
    expenseData.amount ?? Number(expense.amount),
    expenseData.currency ?? expense.currency,
    expenseData.date ?? expense.date
  )

  const updatedExpense = await db.expense.update({
    where: { id },
    data: {
      ...expenseData,
      ...secondary,
      Receipt: receiptData
        ? {
            upsert: {
              create: receiptData,
              update: receiptData,
            },
          }
        : undefined,
    },
    include: {
      Receipt: true,
    },
  })

  return asGqlExpense({ __typename: 'Expense', ...updatedExpense })
}

export const deleteExpense: MutationResolvers['deleteExpense'] = async ({
  id,
}) => {
  await assertExpenseEditable(id)

  // Delete the stored receipt objects before removing the rows
  const receipts = await db.receipt.findMany({
    where: { expenseId: id },
    select: { url: true },
  })
  for (const { url } of receipts) {
    await deleteReceiptObject(url)
  }

  await db.receipt.deleteMany({
    where: { expenseId: id },
  })

  const deletedExpense = await db.expense.delete({
    where: { id },
  })

  return asGqlExpense({ __typename: 'Expense', ...deletedExpense })
}

export const ExpenseResult = {
  __resolveType(obj: { __typename: string }): string {
    if (obj.__typename === 'ExpenseValidationError') {
      return 'ExpenseValidationError'
    }
    return 'Expense'
  },
}

// Use a relation the parent query already loaded (`include`); look it up only
// when it was not. `in`, not `??`: an included optional relation can be null.
const included = <T>(root: unknown, key: string, load: () => T): T => {
  const row = root as Record<string, unknown> | undefined
  return row && key in row ? (row[key] as T) : load()
}

export const Expense: ExpenseRelationResolvers = {
  category: (_obj, { root }) =>
    included(root, 'category', () =>
      db.expense.findUnique({ where: { id: root?.id } }).category()
    ),
  Sector: (_obj, { root }) => {
    return db.expense.findUnique({ where: { id: root?.id } }).Sector()
  },
  trip: (_obj, { root }) =>
    included(root, 'Trip', () =>
      db.expense.findUnique({ where: { id: root?.id } }).Trip()
    ),
  project: (_obj, { root }) => {
    return db.expense.findUnique({ where: { id: root?.id } }).Project()
  },
  user: (_obj, { root }) => {
    return db.expense.findUnique({ where: { id: root?.id } }).User()
  },
  receipt: (_obj, { root }) =>
    included(root, 'Receipt', () =>
      db.expense.findUnique({ where: { id: root?.id } }).Receipt()
    ),
  totalCo2Emissions: (_obj, { root }) => {
    return (
      (root?.scope1Co2Emissions || 0) +
      (root?.scope2Co2Emissions || 0) +
      (root?.scope3Co2Emissions || 0)
    )
  },
}
