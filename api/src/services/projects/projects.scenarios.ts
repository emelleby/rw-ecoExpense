import type { Prisma, Project } from '@prisma/client'
import type { ScenarioData } from '@redwoodjs/testing/api'

export const standard = defineScenario<Prisma.ProjectCreateArgs>({
  user: {
    one: {
      data: {
        username: 'projectowner',
        email: 'projectowner@example.com',
        Organization: { create: { regnr: 'reg000001', name: 'Org' } },
      },
    },
  },
  project: {
    one: (scenario) => ({
      data: { name: 'String', organizationId: scenario.user.one.organizationId },
    }),
    two: (scenario) => ({
      data: { name: 'String', organizationId: scenario.user.one.organizationId },
    }),
  },
})

export type StandardScenario = ScenarioData<Project, 'project'>
