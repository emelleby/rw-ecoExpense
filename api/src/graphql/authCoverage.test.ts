import fs from 'fs'
import path from 'path'

const definitions = () =>
  fs
    .readdirSync(__dirname)
    .filter((f) => f.endsWith('.sdl.ts'))
    .flatMap((f) => require(path.join(__dirname, f)).schema.definitions)
    .filter((def) =>
      ['ObjectTypeDefinition', 'ObjectTypeExtension'].includes(def.kind)
    )

const fields = () =>
  definitions().flatMap((def) =>
    (def.fields ?? []).map((field) => ({
      name: `${def.name.value}.${field.name.value}`,
      field,
    }))
  )

const findField = (name: string) => {
  const found = fields().find((f) => f.name === name)
  if (!found) throw new Error(`${name} not found in any SDL`)
  return found.field
}

const rolesOf = (field) => {
  const directive = field.directives?.find(
    (d) => d.name.value === 'requireAuth'
  )
  const arg = directive?.arguments?.find((a) => a.name.value === 'roles')
  return arg ? arg.value.values.map((v) => v.value).sort() : []
}

describe('schema access', () => {
  test('only the shared trip report is public', () => {
    const publicFields = fields()
      .filter(({ field }) =>
        field.directives?.some((d) => d.name.value === 'skipAuth')
      )
      .map(({ name }) => name)

    expect(publicFields).toEqual(['Query.sharedTripReport'])
  })

  // Query.user is not listed: the profile page loads your own record through
  // it, so the service checks who may read whom instead.
  test.each([
    ['Query.users', ['superuser']],
    ['Query.usersByOrganization', ['admin', 'superuser']],
    ['Mutation.updateUserStatus', ['admin', 'superuser']],
    ['Mutation.deleteUser', ['admin', 'superuser']],
    ['Mutation.createOrganization', ['superuser']],
    ['Mutation.updateOrganization', ['superuser']],
    ['Mutation.deleteOrganization', ['superuser']],
    ['Mutation.updateMyOrganization', ['admin']],
    ['Mutation.deactivateMyOrganization', ['admin']],
    ['Mutation.createSector', ['superuser']],
    ['Mutation.updateSector', ['superuser']],
    ['Mutation.deleteSector', ['superuser']],
    ['Mutation.createExpenseCategory', ['superuser']],
    ['Mutation.updateExpenseCategory', ['superuser']],
    ['Mutation.deleteExpenseCategory', ['superuser']],
    ['Query.tasks', ['superuser']],
    ['Query.managedUsers', ['superuser']],
    ['Query.managedOrganizations', ['superuser']],
    ['Mutation.manageUser', ['superuser']],
    ['Mutation.purgeUser', ['superuser']],
    ['Mutation.purgeOrganization', ['superuser']],
    ['Mutation.approveReimbursement', ['admin']],
    ['Mutation.rejectReimbursement', ['admin']],
    ['Query.tripsForReview', ['admin']],
  ])('%s requires roles %j', (name, roles) => {
    expect(rolesOf(findField(name))).toEqual(roles)
  })

  test('only onboarding and membership fields allow signed-in users without an active membership', () => {
    const signedInFields = fields()
      .filter(({ field }) =>
        field.directives?.some((d) => d.name.value === 'requireSignedIn')
      )
      .map(({ name }) => name)
      .sort()

    expect(signedInFields).toEqual([
      'Mutation.cancelJoinRequest',
      'Mutation.createMyOrganization',
      'Mutation.requestToJoinOrganization',
      'Mutation.switchOrganization',
      'Query.myMemberships',
      'Query.organizations',
    ])
  })

  // <slices>
})
