export const schema = gql`
  type Trip {
    id: Int!
    name: String!
    description: String
    startDate: DateTime!
    endDate: DateTime!
    userId: Int!
    user: User!
    expenses: [Expense]!
    approvedDate: DateTime
    reimbursementStatus: ReimbursementStatus!
    transactionId: String
    projectId: Int
    project: Project
    secondaryCurrency: String
    isPrivate: Boolean!
    shareToken: String
    rejectionReason: String
    reviewedAt: DateTime
  }

  # Public shared report: a closed type with no relations, so a signed-out
  # viewer cannot walk the graph from it.
  type SharedTripReport {
    name: String!
    description: String
    startDate: DateTime!
    endDate: DateTime!
    approvedDate: DateTime
    reimbursementStatus: ReimbursementStatus!
    transactionId: String
    secondaryCurrency: String
    projectName: String
    owner: SharedTripOwner!
    expenses: [SharedTripExpense!]!
  }

  type SharedTripOwner {
    firstName: String
    lastName: String
    email: String
    homeAddress: String
    workAddress: String
    bankAccount: String
    iban: String
    swiftBic: String
    internationalAccountName: String
    internationalBankAddress: String
  }

  type SharedTripExpense {
    date: DateTime!
    description: String
    merchant: String
    categoryName: String
    nokAmount: Float!
    secondaryAmount: Float
    kwh: Float
    scope1Co2Emissions: Float!
    scope2Co2Emissions: Float!
    scope3Co2Emissions: Float!
    totalCo2Emissions: Float!
    receiptUrl: String
  }

  enum ReimbursementStatus {
    NOT_REQUESTED
    PENDING
    REJECTED
    REIMBURSED
    RECEIVED
  }

  type Query {
    trips: [Trip!]! @requireAuth
    trip(id: Int!): Trip @requireAuth
    tripsByUser(take: Int): [Trip!]! @requireAuth
    topTripsByUser: [Trip!]! @requireAuth
    tripsForReview(status: ReimbursementStatus): [Trip!]!
      @requireAuth(roles: ["admin"])
    sharedTripReport(token: String!): SharedTripReport @skipAuth
  }

  input CreateTripInput {
    name: String!
    startDate: DateTime!
    endDate: DateTime!
    userId: Int!
    description: String
    reimbursementStatus: ReimbursementStatus = NOT_REQUESTED
    projectId: Int! # Remove the optional type here
    secondaryCurrency: String
  }

  input UpdateTripInput {
    name: String
    description: String
    startDate: DateTime
    endDate: DateTime
    userId: Int
    approvedDate: DateTime
    reimbursementStatus: ReimbursementStatus
    transactionId: String
    projectId: Int
    secondaryCurrency: String
    isPrivate: Boolean
  }

  type Mutation {
    createTrip(input: CreateTripInput!): Trip! @requireAuth
    updateTrip(id: Int!, input: UpdateTripInput!): Trip! @requireAuth
    deleteTrip(id: Int!): Trip! @requireAuth
    submitTripForReimbursement(id: Int!): Trip! @requireAuth
    withdrawReimbursementRequest(id: Int!): Trip! @requireAuth
    approveReimbursement(id: Int!, transactionId: String): Trip!
      @requireAuth(roles: ["admin"])
    rejectReimbursement(id: Int!, reason: String!): Trip!
      @requireAuth(roles: ["admin"])
    confirmReimbursementReceived(id: Int!): Trip! @requireAuth
    createShareLink(tripId: Int!): Trip! @requireAuth
    revokeShareLink(tripId: Int!): Trip! @requireAuth
  }
`
