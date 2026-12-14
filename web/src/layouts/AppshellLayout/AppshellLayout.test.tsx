import { render } from '@redwoodjs/testing/web'

import AppshellLayout from './AppshellLayout'

//   Improve this test with help from the Redwood Testing Doc:
//   https://redwoodjs.com/docs/testing#testing-pages-layouts

describe('AppshellLayout', () => {
  it('renders successfully', () => {
    mockCurrentUser({
      id: 'user_test',
      dbUserId: 42,
      organizationId: 1,
      role: 'MEMBER',
      isSuperuser: false,
      status: 'ACTIVE',
      roles: ['member'],
    })
    expect(() => {
      render(<AppshellLayout title="Test" />)
    }).not.toThrow()
  })
})
