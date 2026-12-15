// import { Link, routes } from '@cedarjs/router'
import { Metadata } from '@cedarjs/web'

import { useAuth } from 'src/auth'
import ProfileCell from 'src/components/Profile/ProfileCell'

const ProfilePage = () => {
  const { currentUser } = useAuth()

  return (
    <>
      <Metadata title="My Profile" description="User profile page" />
      <ProfileCell id={currentUser.dbUserId as number} />
    </>
  )
}

export default ProfilePage
