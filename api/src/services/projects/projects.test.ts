import { ForbiddenError } from '@cedarjs/graphql-server'

import { withoutPromiseTypes, signInAs } from '../../lib/authz.testHelpers'

import {
  projects,
  project,
  createProject,
  updateProject,
  deleteProject,
  Project,
} from './projects'

describe('projects', () => {
  scenario('authz', 'returns the projects of my organization', async (s) => {
    signInAs(s.user.memberA1)

    const result = await projects({})

    expect(withoutPromiseTypes(result).map((p) => p.id)).toEqual([
      s.project.A.id,
    ])
  })

  scenario('authz', 'returns a single project', async (s) => {
    signInAs(s.user.memberA1)

    const result = await project({ id: s.project.A.id })

    expect(result.name).toEqual('Project A')
  })

  scenario('authz', 'creates a project', async (s) => {
    signInAs(s.user.memberA1)

    const result = await createProject({
      input: { name: 'New project', active: true },
    })

    expect(result.name).toEqual('New project')
    expect(result.organizationId).toEqual(s.organization.A.id)
  })

  scenario('authz', 'updates a project', async (s) => {
    signInAs(s.user.adminA)

    const result = await updateProject({
      id: s.project.A.id,
      input: { name: 'Renamed', active: true },
    })

    expect(result.name).toEqual('Renamed')
  })

  scenario('authz', 'deletes a project', async (s) => {
    signInAs(s.user.adminA)
    const created = await createProject({
      input: { name: 'Temporary', active: true },
    })

    await deleteProject({ id: created.id })

    expect(
      withoutPromiseTypes(await projects({})).map((p) => p.id)
    ).not.toContain(created.id)
  })
})

describe('access', () => {
  scenario(
    'authz',
    'a user from another organization cannot read a project',
    async (s) => {
      signInAs(s.user.memberB)

      await expect(project({ id: s.project.A.id })).rejects.toThrow(
        ForbiddenError
      )
    }
  )

  scenario('authz', 'a pending user cannot list projects', async (s) => {
    signInAs(s.user.pendingA)

    await expect(async () => projects({})).rejects.toThrow(
      'Your membership is not active'
    )
  })

  scenario(
    'authz',
    'a user from another organization cannot change a project',
    async (s) => {
      signInAs(s.user.adminB)

      await expect(
        updateProject({
          id: s.project.A.id,
          input: { name: 'Hacked', active: true },
        })
      ).rejects.toThrow(ForbiddenError)
      await expect(deleteProject({ id: s.project.A.id })).rejects.toThrow(
        ForbiddenError
      )
      signInAs(s.user.memberA1)
      expect((await project({ id: s.project.A.id })).name).toEqual('Project A')
    }
  )

  scenario(
    'authz',
    'a member cannot change or delete a project, not even their own',
    async (s) => {
      signInAs(s.user.memberA1)
      const own = await createProject({
        input: { name: 'My project', active: true },
      })

      for (const id of [s.project.A.id, own.id]) {
        await expect(
          updateProject({ id, input: { name: 'Changed', active: false } })
        ).rejects.toThrow('Only an admin can do that')
        await expect(deleteProject({ id })).rejects.toThrow(
          'Only an admin can do that'
        )
      }
      expect((await project({ id: own.id })).name).toEqual('My project')
    }
  )

  scenario(
    'authz',
    'a new project always belongs to my organization',
    async (s) => {
      signInAs(s.user.memberA1)

      const result = await createProject({
        input: { name: 'Sneaky', organizationId: s.organization.B.id } as never,
      })

      expect(result.organizationId).toEqual(s.organization.A.id)
    }
  )

  scenario(
    'authz',
    'a project cannot be moved to another organization',
    async (s) => {
      signInAs(s.user.adminA)

      const result = await updateProject({
        id: s.project.A.id,
        input: { organizationId: s.organization.B.id } as never,
      })

      expect(result.organizationId).toEqual(s.organization.A.id)
    }
  )

  scenario(
    'authz',
    'a project shows a member only their own trips',
    async (s) => {
      signInAs(s.user.memberA2)

      expect(await Project.trips({}, { root: s.project.A } as never)).toEqual(
        []
      )
    }
  )

  scenario('authz', 'a project shows an admin all trips in it', async (s) => {
    signInAs(s.user.adminA)

    const trips = (await Project.trips({}, { root: s.project.A } as never)) as {
      id: number
    }[]
    expect(trips.map((t) => t.id).sort()).toEqual(
      [s.trip.draftA1.id, s.trip.pendingA1.id].sort()
    )
  })

  scenario(
    'authz',
    'a project shows a member only their own expenses',
    async (s) => {
      signInAs(s.user.memberA2)

      expect(
        await Project.expenses({}, { root: s.project.A } as never)
      ).toEqual([])
    }
  )

  // <slices>
})
