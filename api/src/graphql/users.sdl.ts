export const schema = gql`
  type User {
    id: Int!
    clerkId: String
    username: String!
    email: String!
    firstName: String
    lastName: String
    bankAccount: String
    iban: String
    swiftBic: String
    internationalAccountName: String
    internationalBankAddress: String
    status: USER_STATUS
    "Role in the organization the user is shown in (null if not a member there)"
    role: USER_ROLE
    homeAddress: String
    workAddress: String
    homeLatitude: Float
    homeLongitude: Float
    workLatitude: Float
    workLongitude: Float
    organizationId: Int
    organization: Organization
    expenses: [Expense]!
    trips: [Trip]!
    projects: [Project]!
  }

  enum USER_STATUS {
    PENDING
    ACTIVE
    INACTIVE
  }

  type Query {
    users: [User!]! @requireAuth(roles: ["superuser"])
    user(id: Int!): User @requireAuth
    usersByOrganization(organizationId: Int!): [User!]!
      @requireAuth(roles: ["admin", "superuser"])
  }

  "Profile fields a user may change on their own account. Bank details: updateMyBankAccount."
  input UpdateMyProfileInput {
    firstName: String
    lastName: String
    homeAddress: String
    workAddress: String
    homeLatitude: Float
    homeLongitude: Float
    workLatitude: Float
    workLongitude: Float
  }

  input UpdateBankAccountInput {
    bankAccount: String
    iban: String
    swiftBic: String
    internationalAccountName: String
    internationalBankAddress: String
  }

  # Membership mutations act on the user's membership in the caller's active organization.
  # Superusers may name another organization; for admins it must be their active one.
  type Mutation {
    updateMyProfile(input: UpdateMyProfileInput!): User! @requireAuth
    updateMyBankAccount(input: UpdateBankAccountInput!): User! @requireAuth
    approveJoinRequest(
      userId: Int!
      role: USER_ROLE!
      organizationId: Int
    ): User! @requireAuth(roles: ["admin", "superuser"])
    rejectJoinRequest(userId: Int!, organizationId: Int): User!
      @requireAuth(roles: ["admin", "superuser"])
    setMemberRole(userId: Int!, role: USER_ROLE!, organizationId: Int): User!
      @requireAuth(roles: ["admin", "superuser"])
    deactivateMember(userId: Int!, organizationId: Int): User!
      @requireAuth(roles: ["admin", "superuser"])
    reactivateMember(userId: Int!, organizationId: Int): User!
      @requireAuth(roles: ["admin", "superuser"])
    deleteUser(id: Int!): User! @requireAuth(roles: ["superuser"])
  }
`
