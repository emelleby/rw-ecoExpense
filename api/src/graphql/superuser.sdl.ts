// Superuser tools for managing test data: every user and organization across
// the platform, with hard deletes that take the data they own with them.
export const schema = gql`
  type ManagedUser {
    id: Int!
    clerkId: String
    username: String!
    email: String!
    firstName: String
    lastName: String
    role: USER_ROLE
    isSuperuser: Boolean!
    status: USER_STATUS
    organizationId: Int
    organizationName: String
    tripCount: Int!
    expenseCount: Int!
  }

  type ManagedOrganization {
    id: Int!
    regnr: String!
    name: String!
    createdAt: DateTime!
    "INACTIVE: its admin deactivated it and it waits to be deleted"
    status: ORGANIZATION_STATUS!
    deactivatedAt: DateTime
    userCount: Int!
    projectCount: Int!
    tripCount: Int!
    expenseCount: Int!
  }

  enum USER_ROLE {
    MEMBER
    ADMIN
  }

  "What a purge removed from the database."
  type PurgeResult {
    users: Int!
    projects: Int!
    trips: Int!
    expenses: Int!
  }

  type Query {
    managedUsers: [ManagedUser!]! @requireAuth(roles: ["superuser"])
    managedOrganizations: [ManagedOrganization!]!
      @requireAuth(roles: ["superuser"])
  }

  input ManageUserInput {
    username: String
    email: String
    firstName: String
    lastName: String
    role: USER_ROLE
    status: USER_STATUS
    organizationId: Int
  }

  type Mutation {
    manageUser(id: Int!, input: ManageUserInput!): ManagedUser!
      @requireAuth(roles: ["superuser"])
    purgeUser(id: Int!): PurgeResult! @requireAuth(roles: ["superuser"])
    purgeOrganization(id: Int!): PurgeResult! @requireAuth(roles: ["superuser"])
  }
`
