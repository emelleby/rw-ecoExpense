import { Metadata } from '@cedarjs/web'

import ReimbursementReviewCell from 'src/components/ReimbursementReviewCell'

const ReimbursementReviewPage = () => (
  <>
    <Metadata title="Reimbursement requests" />
    <ReimbursementReviewCell status="PENDING" />
  </>
)

export default ReimbursementReviewPage
