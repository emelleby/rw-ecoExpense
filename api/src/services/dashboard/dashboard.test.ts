import { signInAs } from '../../lib/authz.testHelpers'

import { dashboard } from './dashboard'

describe('access', () => {
  scenario('authz', 'a pending user cannot see the dashboard', async (s) => {
    signInAs(s.user.pendingA)

    await expect(dashboard()).rejects.toThrow('Your membership is not active')
  })

  // <slices>
})
