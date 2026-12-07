import type { Prisma, Expense } from '@prisma/client'
import type { ScenarioData } from '@redwoodjs/testing/api'

export const standard = defineScenario<Prisma.ExpenseCreateArgs>({
  user: {
    one: {
      data: {
        username: 'expenseowner',
        email: 'expenseowner@example.com',
        Organization: { create: { regnr: 'reg000001', name: 'Org' } },
      },
    },
  },
  project: { one: { data: { name: 'Project' } } },
  expense: {
    one: (scenario) => ({
      data: {
        amount: 100,
        currency: 'NOK',
        nokAmount: 100,
        category: { create: { name: 'Category1', norName: 'Kategori1' } },
        User: { connect: { id: scenario.user.one.id } },
        Trip: {
          create: {
            name: 'Trip1',
            startDate: '2024-12-02T20:00:56.229Z',
            endDate: '2024-12-02T20:00:56.229Z',
            reimbursementStatus: 'NOT_REQUESTED',
            userId: scenario.user.one.id,
            projectId: scenario.project.one.id,
          },
        },
      },
    }),
    two: (scenario) => ({
      data: {
        amount: 200,
        currency: 'NOK',
        nokAmount: 200,
        category: { create: { name: 'Category2', norName: 'Kategori2' } },
        User: { connect: { id: scenario.user.one.id } },
        Trip: {
          create: {
            name: 'Trip2',
            startDate: '2024-12-02T20:00:56.229Z',
            endDate: '2024-12-02T20:00:56.229Z',
            reimbursementStatus: 'NOT_REQUESTED',
            userId: scenario.user.one.id,
            projectId: scenario.project.one.id,
          },
        },
      },
    }),
    withPendingTrip: (scenario) => ({
      data: {
        amount: 5000,
        currency: 'NOK',
        nokAmount: 5000,
        category: { create: { name: 'Category3', norName: 'Kategori3' } },
        User: { connect: { id: scenario.user.one.id } },
        Trip: {
          create: {
            name: 'Trip3',
            startDate: '2024-12-02T20:00:56.229Z',
            endDate: '2024-12-02T20:00:56.229Z',
            reimbursementStatus: 'PENDING',
            userId: scenario.user.one.id,
            projectId: scenario.project.one.id,
          },
        },
      },
    }),
    withReimbursedTrip: (scenario) => ({
      data: {
        amount: 6000,
        currency: 'NOK',
        nokAmount: 6000,
        category: { create: { name: 'Category4', norName: 'Kategori4' } },
        User: { connect: { id: scenario.user.one.id } },
        Trip: {
          create: {
            name: 'Trip4',
            startDate: '2024-12-02T20:00:56.229Z',
            endDate: '2024-12-02T20:00:56.229Z',
            reimbursementStatus: 'REIMBURSED',
            userId: scenario.user.one.id,
            projectId: scenario.project.one.id,
          },
        },
      },
    }),
  },
})

export type StandardScenario = ScenarioData<Expense, 'expense'>

export { authz } from '../../lib/authz.scenarios'
