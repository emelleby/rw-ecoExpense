import { Metadata } from '@redwoodjs/web'

import { useAuth } from 'src/auth'
import MyOrganizationCell from 'src/components/MyOrganizationCell'

const MyOrganizationPage = () => {
  const { currentUser } = useAuth()

  return (
    <>
      <Metadata title="Organization" description="Manage your organization" />
      <MyOrganizationCell id={currentUser.organizationId as number} />
    </>
  )
}

export default MyOrganizationPage
