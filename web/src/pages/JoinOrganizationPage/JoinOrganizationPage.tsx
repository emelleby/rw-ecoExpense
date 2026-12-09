import { Metadata } from '@redwoodjs/web'

import OnboardingCell from 'src/components/OnboardingCell'

const JoinOrganizationPage = () => (
  <>
    <Metadata title="Join an organization" />
    <div className="mx-auto w-full max-w-md p-6">
      <OnboardingCell />
    </div>
  </>
)

export default JoinOrganizationPage
