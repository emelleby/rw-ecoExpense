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

  // <slices>
})
