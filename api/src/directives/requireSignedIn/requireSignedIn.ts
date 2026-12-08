import gql from 'graphql-tag'

import type { ValidatorDirectiveFunc } from '@redwoodjs/graphql-server'
import {
  AuthenticationError,
  createValidatorDirective,
} from '@redwoodjs/graphql-server'

import { isAuthenticated } from 'src/lib/auth'

export const schema = gql`
  """
  Signed in with Clerk, with or without an active membership. Only for onboarding
  fields (docs/auth-hardening-plan.md 2.2); everything else uses @requireAuth.
  """
  directive @requireSignedIn on FIELD_DEFINITION
`

const validate: ValidatorDirectiveFunc = () => {
  if (!isAuthenticated()) {
    throw new AuthenticationError("You don't have permission to do that.")
  }
}

const requireSignedIn = createValidatorDirective(schema, validate)

export default requireSignedIn
