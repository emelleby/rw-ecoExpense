import { Metadata } from '@redwoodjs/web'

import NewOrganization from 'src/components/Organization/NewOrganization/NewOrganization'

const CreateOrganizationPage = () => (
  <>
    <Metadata title="Create organization" />
    <div className="mx-auto w-full max-w-md p-6">
      <NewOrganization onboarding />
    </div>
  </>
)

export default CreateOrganizationPage
