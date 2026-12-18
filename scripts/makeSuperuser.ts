// The only way to create a superuser. See docs/auth-hardening-plan.md §6 (1.3).
//
//   yarn cedar exec makeSuperuser --email someone@example.com
import { db } from 'api/src/lib/db'
import { OLDEST_FIRST } from 'api/src/lib/memberships'

export default async ({ args }: { args: { email?: string } }) => {
  await db.$transaction(async (tx) => {
    // Throws for a missing or unknown email
    const user = await tx.user.update({
      where: { email: args.email },
      data: { isSuperuser: true },
      include: { Membership: { orderBy: OLDEST_FIRST } },
    })
    // Superuser roles come with an active membership: activate the oldest one if none is active
    const [oldest] = user.Membership
    if (oldest && !user.Membership.some((m) => m.status === 'ACTIVE')) {
      await tx.membership.update({
        where: { id: oldest.id },
        data: { status: 'ACTIVE' },
      })
    }
    await tx.auditLog.create({
      data: {
        actorUserId: null,
        organizationId: oldest?.organizationId ?? null,
        action: 'user.superuser.grant',
        targetType: 'User',
        targetId: String(user.id),
      },
    })
  })

  console.log(`${args.email} is now a superuser`)
}
