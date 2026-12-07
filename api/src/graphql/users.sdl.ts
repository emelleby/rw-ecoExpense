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
    status: USER_STATUS!
    homeAddress: String
    workAddress: String
    homeLatitude: Float
    homeLongitude: Float
    workLatitude: Float
    workLongitude: Float
    organizationId: Int!
    organization: Organization!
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
    usersByOrganization(organizationId: Int!): [User!]! @requireAuth(roles: ["admin", "superuser"])
  }

  input CreateUserInput {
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
    status: USER_STATUS!
    organizationId: Int!
    homeAddress: String
    workAddress: String
    homeLatitude: Float
    homeLongitude: Float
    workLatitude: Float
    workLongitude: Float
  }

  input UpdateUserInput {
    clerkId: String
    username: String
    email: String
    firstName: String
    lastName: String
    bankAccount: String
    iban: String
    swiftBic: String
    internationalAccountName: String
    internationalBankAddress: String
    status: USER_STATUS
    organizationId: Int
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

  type Mutation {
    createUser(input: CreateUserInput!): User! @requireAuth
    updateUser(id: Int!, input: UpdateUserInput!): User! @requireAuth
    deleteUser(id: Int!): User! @requireAuth(roles: ["admin", "superuser"])
    updateMyBankAccount(input: UpdateBankAccountInput!): User! @requireAuth
    updateUserStatus(id: Int!): User! @requireAuth(roles: ["admin", "superuser"])
    updateUserRole(id: String!, role: String!, organizationId: Int!): User!
      @requireAuth
  }
`
