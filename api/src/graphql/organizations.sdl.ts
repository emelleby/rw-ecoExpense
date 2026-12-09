export const schema = gql`
  type Organization {
    id: Int!
    regnr: String!
    name: String!
    description: String
    createdAt: DateTime!
    "INACTIVE: its admin deactivated it; it waits for a superuser to delete it"
    status: ORGANIZATION_STATUS!
    deactivatedAt: DateTime
    users: [User]!
    suppliers: [Supplier]!
  }

  enum ORGANIZATION_STATUS {
    ACTIVE
    INACTIVE
  }

  type Query {
    organizations: [Organization!]! @requireSignedIn
    organization(id: Int!): Organization @requireAuth
  }

  input CreateOrganizationInput {
    regnr: String!
    name: String!
    description: String
  }

  input UpdateOrganizationInput {
    regnr: String
    name: String
    description: String
    status: ORGANIZATION_STATUS
  }

  input UpdateMyOrganizationInput {
    regnr: String
    name: String
    description: String
  }

  type Mutation {
    createOrganization(input: CreateOrganizationInput!): Organization!
      @requireAuth(roles: ["superuser"])
    updateOrganization(
      id: Int!
      input: UpdateOrganizationInput!
    ): Organization! @requireAuth(roles: ["superuser"])
    deleteOrganization(id: Int!): Organization!
      @requireAuth(roles: ["superuser"])
    "The admin's active organization."
    updateMyOrganization(input: UpdateMyOrganizationInput!): Organization!
      @requireAuth(roles: ["admin"])
    "Takes the admin's active organization out of use for everyone in it, for a superuser to delete. confirmName must be its name."
    deactivateMyOrganization(confirmName: String!): Organization!
      @requireAuth(roles: ["admin"])
  }
`
