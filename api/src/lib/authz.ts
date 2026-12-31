import { ForbiddenError } from '@cedarjs/graphql-server'

import { db } from 'src/lib/db'

const NOT_FOUND = 'Not found' // same message for "missing" and "not yours": do not leak which ids exist

// Shared access rules (docs/auth-hardening-plan.md §2.3). Covered through the service tests.

export const me = () => {
  const u = context.currentUser
  if (!u?.dbUserId || u.status !== 'ACTIVE') {
    throw new ForbiddenError('Your membership is not active')
  }
  return u
}

/** The caller is an active admin of this organization. */
export const isOrgAdmin = (organizationId: number) => {
  const u = me()
  return u.role === 'ADMIN' && u.organizationId === organizationId
}

/** Platform admin only (sectors, expense categories, organizations). */
export const requireSuperuser = () => {
  const u = me()
  if (!u.isSuperuser)
    throw new ForbiddenError("You don't have access to do that.")
  return u
}

/**
 * Where a user-owned record gets its organization from: the RECORD's organization (via its project),
 * never the owner's. A user can be in several organizations (D10).
 */
/**
 * A rate belongs to its organization or its customer. A user-owned rate with neither belongs to no organization:
 * its owner can be in several (D10). No API creates such rates.
 */
const rateInOrg = (o: number) => ({
  OR: [{ organizationId: o }, { customer: { organizationId: o } }],
})

export const IN_ORG = {
  trip: (o: number) => ({ Project: { organizationId: o } }),
  expense: (o: number) => ({ Trip: { Project: { organizationId: o } } }),
  // ponytail: a work entry's rate is its only required link to an organization (project and customer are optional)
  workEntry: (o: number) => ({ rate: rateInOrg(o) }),
}

/** Prisma `where` for records a user may WRITE in the active organization: always only their own. */
export const writableByMe = <M extends keyof typeof IN_ORG>(model: M) => {
  const u = me()
  const inOrg = IN_ORG[model](u.organizationId) as ReturnType<
    (typeof IN_ORG)[M]
  >
  return { AND: [inOrg, { userId: u.dbUserId }] }
}

/** Prisma `where` for records a user may READ in the active organization: own, or all if admin. */
export const readableByMe = <M extends keyof typeof IN_ORG>(model: M) => {
  const u = me()
  const inOrg = IN_ORG[model](u.organizationId) as ReturnType<
    (typeof IN_ORG)[M]
  >
  return u.role === 'ADMIN' ? inOrg : { AND: [inOrg, { userId: u.dbUserId }] }
}

/** The project is in the active organization. */
export const assertProjectInMyOrg = async (id: number) => {
  const project = await db.project.findFirst({
    where: { id, organizationId: me().organizationId },
  })
  if (!project) throw new ForbiddenError(NOT_FOUND)
  return project
}

/** The project is in the active organization and the caller is an admin there. */
export const assertProjectWritable = async (id: number) => {
  const project = await assertProjectInMyOrg(id)
  if (!isOrgAdmin(project.organizationId)) {
    throw new ForbiddenError('Only an admin can do that')
  }
  return project
}

/** Prisma `where` for rates in the active organization. */
export const ratesInMyOrg = () => rateInOrg(me().organizationId)

export const assertRateInMyOrg = async (id: number) => {
  const rate = await db.rate.findFirst({ where: { id, ...ratesInMyOrg() } })
  if (!rate) throw new ForbiddenError(NOT_FOUND)
  return rate
}

/** The customer is in the active organization. */
export const assertCustomerInMyOrg = async (id: number) => {
  const customer = await db.customer.findFirst({
    where: { id, organizationId: me().organizationId },
  })
  if (!customer) throw new ForbiddenError(NOT_FOUND)
  return customer
}

export const assertTripReadable = async (tripId: number) => {
  const trip = await db.trip.findFirst({
    where: { id: tripId, ...readableByMe('trip') },
  })
  if (!trip) throw new ForbiddenError(NOT_FOUND)
  return trip
}

/** The trip is the caller's own and still open for changes (NOT_REQUESTED or REJECTED). */
export const assertTripEditable = async (tripId: number) => {
  const trip = await db.trip.findFirst({
    where: { id: tripId, ...writableByMe('trip') },
  })
  if (!trip) throw new ForbiddenError(NOT_FOUND)
  if (!['NOT_REQUESTED', 'REJECTED'].includes(trip.reimbursementStatus)) {
    throw new ForbiddenError(
      `Cannot modify a trip that is ${trip.reimbursementStatus.toLowerCase()}`
    )
  }
  return trip
}

export const assertExpenseReadable = async (id: number) => {
  const expense = await db.expense.findFirst({
    where: { id, ...readableByMe('expense') },
    include: { Receipt: true, Trip: true },
  })
  if (!expense) throw new ForbiddenError(NOT_FOUND)
  return expense
}

/** The expense is the caller's own and its trip is still open for changes. */
export const assertExpenseEditable = async (id: number) => {
  const expense = await db.expense.findFirst({
    where: { id, ...writableByMe('expense') },
  })
  if (!expense) throw new ForbiddenError(NOT_FOUND)
  await assertTripEditable(expense.tripId)
  return expense
}

/** Records an action in the AuditLog. Pass the transaction client when inside one. */
export const audit = (
  action: string,
  targetType: string,
  targetId: number,
  details: object,
  client: Pick<typeof db, 'auditLog'> = db
) =>
  client.auditLog.create({
    data: {
      actorUserId: context.currentUser?.dbUserId ?? null,
      organizationId: context.currentUser?.organizationId ?? null,
      action,
      targetType,
      targetId: String(targetId),
      details,
    },
  })
