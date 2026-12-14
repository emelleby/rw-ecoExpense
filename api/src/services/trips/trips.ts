import type { Prisma } from '@prisma/client'
import type {
  QueryResolvers,
  MutationResolvers,
  TripRelationResolvers,
  ResolversTypes,
} from 'types/graphql'

import { ForbiddenError, UserInputError } from '@redwoodjs/graphql-server'

import {
  assertProjectInMyOrg,
  assertTripEditable,
  assertTripReadable,
  audit,
  isOrgAdmin,
  me,
  readableByMe,
  writableByMe,
} from 'src/lib/authz'
import { getConversionRate } from 'src/lib/currency'
import { db } from 'src/lib/db'

export const trips: QueryResolvers['trips'] = () => {
  return db.trip.findMany({ where: writableByMe('trip') })
}

export const trip: QueryResolvers['trip'] = ({ id }) => assertTripReadable(id)

export const topTripsByUser: QueryResolvers['topTripsByUser'] = () => {
  return db.trip.findMany({
    where: writableByMe('trip'),
    take: 5,
  })
}
// Added to only fetch trips for the current user
export const tripsByUser: QueryResolvers['tripsByUser'] = ({ take }) => {
  return db.trip.findMany({
    where: writableByMe('trip'),
    take: take || undefined,
    orderBy: {
      startDate: 'desc',
    },
  })
}

// Public: built by hand from one select so nothing outside the report leaks.
export const sharedTripReport: QueryResolvers['sharedTripReport'] = async ({
  token,
}) => {
  const trip = await db.trip.findUnique({
    where: { shareToken: token },
    select: {
      name: true,
      description: true,
      startDate: true,
      endDate: true,
      approvedDate: true,
      reimbursementStatus: true,
      transactionId: true,
      secondaryCurrency: true,
      Project: { select: { name: true } },
      User: {
        select: {
          firstName: true,
          lastName: true,
          email: true,
          homeAddress: true,
          workAddress: true,
          bankAccount: true,
          iban: true,
          swiftBic: true,
          internationalAccountName: true,
          internationalBankAddress: true,
        },
      },
      Expense: {
        orderBy: { date: 'asc' },
        select: {
          date: true,
          description: true,
          merchant: true,
          nokAmount: true,
          secondaryAmount: true,
          kwh: true,
          scope1Co2Emissions: true,
          scope2Co2Emissions: true,
          scope3Co2Emissions: true,
          category: { select: { name: true } },
          Receipt: { select: { url: true } },
        },
      },
    },
  })
  if (!trip) return null

  const { Project, User, Expense, ...rest } = trip
  return {
    ...rest,
    projectName: Project?.name ?? null,
    owner: User,
    expenses: Expense.map(({ category, Receipt, ...e }) => ({
      ...e,
      nokAmount: Number(e.nokAmount),
      secondaryAmount:
        e.secondaryAmount == null ? null : Number(e.secondaryAmount),
      totalCo2Emissions:
        e.scope1Co2Emissions + e.scope2Co2Emissions + e.scope3Co2Emissions,
      categoryName: category?.name ?? null,
      receiptUrl: Receipt?.url ?? null,
    })),
  }
}

export const createTrip: MutationResolvers['createTrip'] = async ({
  input,
}) => {
  const u = me()
  await assertProjectInMyOrg(input.projectId)

  return db.trip.create({
    data: {
      ...input,
      userId: u.dbUserId,
      reimbursementStatus: 'NOT_REQUESTED',
    },
  })
}

// This is a custom way of doing it from AI. The above is RW generated.
// export const createTrip: MutationResolvers['createTrip'] = ({ input }) => {
//   return db.trip.create({
//     data: {
//       name: input.name,
//       description: input.description,
//       startDate: input.startDate,
//       endDate: input.endDate,
//       Project: {
//         connect: {
//           id: input.projectId,
//         },
//       },
//       user: {
//         connect: {
//           id: input.userId,
//         },
//       },
//     },
//   })
// }

// export const createTrip: MutationResolvers['createTrip'] = ({ input }) => {
//   return db.trip.create({
//     data: {
//       name: input.name,
//       description: input.description,
//       startDate: input.startDate,
//       endDate: input.endDate,
//       projectId: input.projectId,  // Direct assignment instead of connect
//       userId: input.userId,        // Direct assignment instead of connect
//     },
//   })
// }

/**
 * Re-convert every expense on a trip into the trip's secondary currency.
 * Runs when that currency is set or changed, so expenses entered before the
 * currency was chosen still get a figure. Each expense converts at its own date.
 *
 * ponytail: sequential backfill inside the mutation. Trips hold tens of
 * expenses. If one ever holds hundreds, move this to a background job.
 */
const backfillSecondaryCurrency = async (
  tripId: number,
  secondaryCurrency: string | null
) => {
  const expenses = await db.expense.findMany({
    where: { tripId },
    select: { id: true, amount: true, currency: true, date: true },
  })

  if (!secondaryCurrency) {
    await db.expense.updateMany({
      where: { tripId },
      data: {
        secondaryCurrency: null,
        secondaryExchangeRate: null,
        secondaryAmount: null,
      },
    })
    return
  }

  // A trip is usually a handful of distinct currency/date pairs, not one per expense.
  const rates = new Map<string, number | null>()

  for (const expense of expenses) {
    const day = new Date(expense.date).toISOString().split('T')[0]
    const key = `${expense.currency}|${day}`

    if (!rates.has(key)) {
      rates.set(
        key,
        await getConversionRate(
          expense.currency,
          secondaryCurrency,
          expense.date
        )
      )
    }

    const rate = rates.get(key)
    if (rate === null) continue // unsupported currency or API down — skip, don't zero it

    await db.expense.update({
      where: { id: expense.id },
      data: {
        secondaryCurrency,
        secondaryExchangeRate: rate,
        secondaryAmount: Number((Number(expense.amount) * rate).toFixed(2)),
      },
    })
  }
}

export const updateTrip: MutationResolvers['updateTrip'] = async ({
  id,
  input,
}) => {
  const existing = await assertTripEditable(id)

  // Owner and approval fields only change through their own flows
  const {
    userId: _userId,
    reimbursementStatus: _reimbursementStatus,
    approvedDate: _approvedDate,
    transactionId: _transactionId,
    ...changes
  } = input

  const updated = await db.trip.update({
    data: changes,
    where: { id },
  })

  if (
    input.secondaryCurrency !== undefined &&
    input.secondaryCurrency !== existing.secondaryCurrency
  ) {
    await backfillSecondaryCurrency(id, updated.secondaryCurrency)
  }

  return updated
}

export const assertTripOwner = async (tripId: number) => {
  const trip = await db.trip.findUnique({ where: { id: tripId } })

  if (!trip || trip.userId !== context.currentUser.dbUserId) {
    throw new ForbiddenError('You do not own this trip')
  }
}

export const createShareLink: MutationResolvers['createShareLink'] = async ({
  tripId,
}) => {
  await assertTripOwner(tripId)

  return db.trip.update({
    where: { id: tripId },
    data: { shareToken: crypto.randomUUID() },
  })
}

export const revokeShareLink: MutationResolvers['revokeShareLink'] = async ({
  tripId,
}) => {
  await assertTripOwner(tripId)

  return db.trip.update({
    where: { id: tripId },
    data: { shareToken: null },
  })
}

// The reimbursement state machine (plan §3). Every status change goes through `move`.
const TRANSITIONS = {
  submit: { from: ['NOT_REQUESTED', 'REJECTED'], to: 'PENDING', who: 'owner' },
  withdraw: { from: ['PENDING'], to: 'NOT_REQUESTED', who: 'owner' },
  approve: { from: ['PENDING'], to: 'REIMBURSED', who: 'admin' },
  reject: { from: ['PENDING'], to: 'REJECTED', who: 'admin' },
  confirm: { from: ['REIMBURSED'], to: 'RECEIVED', who: 'owner' },
} as const

const move = async (
  step: keyof typeof TRANSITIONS,
  id: number,
  extra: Prisma.TripUpdateManyMutationInput = {}
) => {
  const { from, to, who } = TRANSITIONS[step]
  const u = me()
  if (who === 'admin') {
    await assertTripReadable(id)
    if (!isOrgAdmin(u.organizationId)) {
      throw new ForbiddenError('Only an admin can do that')
    }
  } else {
    const own = await db.trip.findFirst({
      where: { id, ...writableByMe('trip') },
    })
    if (!own) throw new ForbiddenError('Not found')
  }

  // Conditional update: two clicks cannot both succeed
  const { count } = await db.trip.updateMany({
    where: { id, reimbursementStatus: { in: [...from] } },
    data: { reimbursementStatus: to, ...extra },
  })
  if (count === 0) throw new ForbiddenError('That status change is not allowed')

  if (step === 'approve' || step === 'reject') {
    await audit(`trip.${step}`, 'Trip', id, { to })
  }
  return db.trip.findUnique({ where: { id } })
}

export const submitTripForReimbursement: MutationResolvers['submitTripForReimbursement'] =
  ({ id }) => move('submit', id, { rejectionReason: null })

export const withdrawReimbursementRequest: MutationResolvers['withdrawReimbursementRequest'] =
  ({ id }) => move('withdraw', id)

export const approveReimbursement: MutationResolvers['approveReimbursement'] =
  ({ id, transactionId }) =>
    move('approve', id, {
      transactionId: transactionId ?? null,
      approvedDate: new Date(),
      reviewedAt: new Date(),
      reviewedById: me().dbUserId,
      shareToken: null,
    })

export const rejectReimbursement: MutationResolvers['rejectReimbursement'] =
  async ({ id, reason }) => {
    if (!reason.trim()) throw new UserInputError('A reason is required')
    return move('reject', id, {
      rejectionReason: reason.trim(),
      reviewedAt: new Date(),
      reviewedById: me().dbUserId,
      shareToken: null,
    })
  }

export const confirmReimbursementReceived: MutationResolvers['confirmReimbursementReceived'] =
  ({ id }) => move('confirm', id)

export const tripsForReview: QueryResolvers['tripsForReview'] = ({
  status,
}) => {
  if (!isOrgAdmin(me().organizationId)) {
    throw new ForbiddenError('Only an admin can do that')
  }
  return db.trip.findMany({
    where: {
      ...readableByMe('trip'),
      reimbursementStatus: status ?? { not: 'NOT_REQUESTED' },
    },
    orderBy: { startDate: 'desc' },
  })
}

export const deleteTrip: MutationResolvers['deleteTrip'] = async ({ id }) => {
  await assertTripEditable(id)

  return db.trip.delete({
    where: { id },
  })
}

export const Trip: TripRelationResolvers = {
  user: (_obj, { root }) => {
    return db.trip.findUnique({ where: { id: root?.id } }).User()
  },
  expenses: (_obj, { root }) => {
    return db.trip
      .findUnique({ where: { id: root?.id } })
      .Expense({ where: readableByMe('expense') }) as unknown as Promise<
      // totalCo2Emissions is computed by the Expense field resolver
      ResolversTypes['Expense'][]
    >
  },
  project: (_obj, { root }) => {
    return db.trip.findUnique({ where: { id: root?.id } }).Project()
  },
}
