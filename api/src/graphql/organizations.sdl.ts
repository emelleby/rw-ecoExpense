export const schema = gql`
  type Organization {
    id: Int!
    regnr: String!
    name: String!
    description: String
    createdAt: DateTime!
    users: [User]!
    suppliers: [Supplier]!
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
  }

  type Mutation {
    createOrganization(input: CreateOrganizationInput!): Organization!
      @requireAuth(roles: ["superuser"])
    updateOrganization(
      id: Int!
      input: UpdateOrganizationInput!
    ): Organization! @requireAuth(roles: ["superuser"])
    deleteOrganization(id: Int!): Organization! @requireAuth(roles: ["superuser"])
  }
`
