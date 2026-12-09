export const schema = gql`
  type Membership {
    status: USER_STATUS
    role: String
    organization: Organization
  }

  type Query {
    myMemberships: [Membership!]! @requireSignedIn
  }

  type Mutation {
    onboardCreateOrganization(input: CreateOrganizationInput!): Organization!
      @requireSignedIn
    requestToJoinOrganization(organizationId: Int!): Membership!
      @requireSignedIn
    cancelJoinRequest(organizationId: Int!): Boolean! @requireSignedIn
    switchOrganization(organizationId: Int!): Membership! @requireSignedIn
  }
`
