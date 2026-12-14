import { db } from 'api/src/lib/db'

import makeSuperuser from './makeSuperuser'

describe('makeSuperuser', () => {
  scenario('authz', 'the named user becomes an active superuser', async (s) => {
    await makeSuperuser({ args: { email: 'pendingA@example.com' } })

    const result = await db.user.findUnique({
      where: { id: s.user.pendingA.id },
      include: { Membership: true },
    })
    expect(result.isSuperuser).toEqual(true)
    expect(result.Membership[0].status).toEqual('ACTIVE')
  })

  scenario('authz', 'an unknown email changes nothing and fails', async () => {
    await expect(
      makeSuperuser({ args: { email: 'nobody@example.com' } })
    ).rejects.toThrow()

    expect(await db.user.count({ where: { isSuperuser: true } })).toEqual(1)
    expect(await db.membership.count({ where: { status: 'PENDING' } })).toEqual(
      1
    )
  })

  scenario(
    'authz',
    'granting superuser is recorded in the audit log',
    async (s) => {
      await makeSuperuser({ args: { email: 'memberA1@example.com' } })

      const rows = await db.auditLog.findMany({
        where: { targetId: String(s.user.memberA1.id) },
      })
      expect(rows).toEqual([
        expect.objectContaining({
          action: 'user.superuser.grant',
          targetType: 'User',
          actorUserId: null,
        }),
      ])
    }
  )
})
