import { ForbiddenError } from '@redwoodjs/graphql-server'

import { withoutPromiseTypes, signInAs } from '../../lib/authz.testHelpers'

import {
  workEntries,
  workEntriesByUser,
  workEntry,
  createWorkEntry,
  updateWorkEntry,
  deleteWorkEntry,
} from './workEntries'

const newEntry = (rateId: number) => ({
  date: '2024-11-21T00:00:00.000Z',
  duration: 1.5,
  rateId,
  description: 'New work',
})

describe('access', () => {
  scenario(
    'authz',
    'a member logs work and sees it in their list',
    async (s) => {
      signInAs(s.user.memberA2)

      const created = await createWorkEntry({
        input: newEntry(s.rate.A.id) as never,
      })

      expect(
        withoutPromiseTypes(await workEntriesByUser()).map((w) => w.id)
      ).toEqual([created.id])
      expect(withoutPromiseTypes(await workEntries()).map((w) => w.id)).toEqual(
        [created.id]
      )
    }
  )

  scenario(
    'authz',
    "a member cannot read another member's work entry",
    async (s) => {
      signInAs(s.user.memberA2)

      await expect(workEntry({ id: s.workEntry.A1.id })).rejects.toThrow(
        ForbiddenError
      )
      expect(await workEntries()).toEqual([])
    }
  )

  scenario(
    'authz',
    'a user from another organization cannot read a work entry',
    async (s) => {
      signInAs(s.user.adminB)

      await expect(workEntry({ id: s.workEntry.A1.id })).rejects.toThrow(
        ForbiddenError
      )
    }
  )

  scenario('authz', 'a pending user cannot list work entries', async (s) => {
    signInAs(s.user.pendingA)

    await expect(async () => workEntriesByUser()).rejects.toThrow(
      'Your membership is not active'
    )
  })

  scenario(
    'authz',
    "an admin can read a member's work entry in their organization",
    async (s) => {
      signInAs(s.user.adminA)

      expect((await workEntry({ id: s.workEntry.A1.id })).id).toEqual(
        s.workEntry.A1.id
      )
      expect(withoutPromiseTypes(await workEntries()).map((w) => w.id)).toEqual(
        [s.workEntry.A1.id]
      )
    }
  )

  scenario(
    'authz',
    "an admin cannot change a member's work entry",
    async (s) => {
      signInAs(s.user.adminA)

      await expect(
        updateWorkEntry({ id: s.workEntry.A1.id, input: { duration: 9 } })
      ).rejects.toThrow(ForbiddenError)
      await expect(deleteWorkEntry({ id: s.workEntry.A1.id })).rejects.toThrow(
        ForbiddenError
      )
      signInAs(s.user.memberA1)
      expect(
        Number((await workEntry({ id: s.workEntry.A1.id })).duration)
      ).toEqual(2)
    }
  )

  scenario(
    'authz',
    "a member cannot change another member's work entry",
    async (s) => {
      signInAs(s.user.memberA2)

      await expect(
        updateWorkEntry({ id: s.workEntry.A1.id, input: { duration: 9 } })
      ).rejects.toThrow(ForbiddenError)
      await expect(deleteWorkEntry({ id: s.workEntry.A1.id })).rejects.toThrow(
        ForbiddenError
      )
    }
  )

  scenario(
    'authz',
    'a new work entry always belongs to the signed-in user',
    async (s) => {
      signInAs(s.user.memberA1)

      const created = await createWorkEntry({
        input: {
          ...newEntry(s.rate.A.id),
          userId: s.user.memberA2.id,
        } as never,
      })

      expect(created.userId).toEqual(s.user.memberA1.id)
    }
  )

  scenario(
    'authz',
    'a work entry cannot be given to another user',
    async (s) => {
      signInAs(s.user.memberA1)

      const updated = await updateWorkEntry({
        id: s.workEntry.A1.id,
        input: { userId: s.user.memberA2.id } as never,
      })

      expect(updated.userId).toEqual(s.user.memberA1.id)
    }
  )

  scenario(
    'authz',
    "a member cannot log work on another organization's rate",
    async (s) => {
      signInAs(s.user.memberA1)

      await expect(
        createWorkEntry({ input: newEntry(s.rate.B.id) as never })
      ).rejects.toThrow(ForbiddenError)
      await expect(
        updateWorkEntry({
          id: s.workEntry.A1.id,
          input: { rateId: s.rate.B.id },
        })
      ).rejects.toThrow(ForbiddenError)
    }
  )

  scenario(
    'authz',
    'the owner can change and delete their work entry',
    async (s) => {
      signInAs(s.user.memberA1)

      await updateWorkEntry({ id: s.workEntry.A1.id, input: { duration: 3 } })
      expect(
        Number((await workEntry({ id: s.workEntry.A1.id })).duration)
      ).toEqual(3)

      await deleteWorkEntry({ id: s.workEntry.A1.id })
      expect(await workEntriesByUser()).toEqual([])
    }
  )

  // <slices>
})
