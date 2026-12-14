import { Prisma, Sector } from '@prisma/client'

import { ForbiddenError } from '@redwoodjs/graphql-server'

import { signInAs } from '../../lib/authz.testHelpers'

import {
  sectors,
  sector,
  createSector,
  updateSector,
  deleteSector,
} from './sectors'
import type { StandardScenario } from './sectors.scenarios'

// The generated write tests run as a superuser (platform admin).
const asSuperuser = () =>
  signInAs({
    id: 1,
    clerkId: 'clerk_superuser',
    isSuperuser: true,
    Membership: [{ organizationId: 1, role: 'MEMBER', status: 'ACTIVE' }],
  })

// Generated boilerplate tests do not account for all circumstances
// and can fail without adjustments, e.g. Float.
//           Please refer to the RedwoodJS Testing Docs:
//       https://redwoodjs.com/docs/testing#testing-services
// https://redwoodjs.com/docs/testing#jest-expect-type-considerations

describe('sectors', () => {
  scenario('returns all sectors', async (scenario: StandardScenario) => {
    const result = await sectors()

    expect(result.length).toEqual(Object.keys(scenario.sector).length)
  })

  scenario('returns a single sector', async (scenario: StandardScenario) => {
    const result = await sector({ id: scenario.sector.one.id })

    expect(result).toEqual(scenario.sector.one)
  })

  scenario('creates a sector', async () => {
    asSuperuser()
    const result = await createSector({
      input: {
        name: 'String4318309',
        factor: 1654.5,
        currency: 'NOK',
      },
    })

    expect(result.name).toEqual('String4318309')
    expect(result.factor).toEqual(new Prisma.Decimal(1654.5))
    expect(result.currency).toEqual('NOK')
  })

  scenario('updates a sector', async (scenario: StandardScenario) => {
    asSuperuser()
    const original = (await sector({ id: scenario.sector.one.id })) as Sector
    const result = await updateSector({
      id: original.id,
      input: { name: 'String61683822' },
    })

    expect(result.name).toEqual('String61683822')
  })

  scenario('deletes a sector', async (scenario: StandardScenario) => {
    asSuperuser()
    const original = (await deleteSector({
      id: scenario.sector.one.id,
    })) as Sector
    const result = await sector({ id: original.id })

    expect(result).toEqual(null)
  })
})

describe('access', () => {
  scenario('authz', 'a member cannot change sectors', async (s) => {
    signInAs(s.user.memberA1)

    await expect(
      createSector({ input: { name: 'Mine', factor: 1, currency: 'NOK' } })
    ).rejects.toThrow(ForbiddenError)
  })

  scenario('authz', 'an admin cannot change sectors', async (s) => {
    const existing = await createSectorAsSuperuser()
    signInAs(s.user.adminA)

    await expect(
      updateSector({ id: existing.id, input: { name: 'Hacked' } })
    ).rejects.toThrow(ForbiddenError)
    await expect(deleteSector({ id: existing.id })).rejects.toThrow(
      ForbiddenError
    )
    expect((await sector({ id: existing.id })).name).toEqual('Fuel')
  })

  // <slices>
})

const createSectorAsSuperuser = () => {
  asSuperuser()
  return createSector({ input: { name: 'Fuel', factor: 2, currency: 'NOK' } })
}
