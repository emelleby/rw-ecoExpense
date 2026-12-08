import { Metadata } from '@redwoodjs/web'

import ManageUsersCell from 'src/components/Superuser/ManageUsersCell'

const ManageUsersPage = () => {
  return (
    <>
      <Metadata title="Manage users" description="Superuser user management" />
      <ManageUsersCell />
    </>
  )
}

export default ManageUsersPage
