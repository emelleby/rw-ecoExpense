// The only way to create a superuser. See docs/auth-hardening-plan.md §6 (1.3).
//
//   yarn rw exec makeSuperuser --email someone@example.com
import { db } from 'api/src/lib/db'

export default async ({ args }: { args: { email?: string } }) => {
  await db.$transaction(async (tx) => {
    // Throws for a missing or unknown email
    const user = await tx.user.update({
      where: { email: args.email },
      data: { isSuperuser: true, status: 'ACTIVE' },
    })
    await tx.auditLog.create({
      data: {
        actorUserId: null,
        organizationId: user.organizationId,
        action: 'user.superuser.grant',
        targetType: 'User',
        targetId: String(user.id),
      },
    })
  })

  console.log(`${args.email} is now a superuser`)
}
