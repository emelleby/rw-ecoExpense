export const schema = gql`
  type Membership {
    status: USER_STATUS
    role: String
    organization: Organization
  }

  type Query {
    myMembership: Membership @requireSignedIn
  }

  type Mutation {
    onboardCreateOrganization(input: CreateOrganizationInput!): Organization!
      @requireSignedIn
    requestToJoinOrganization(organizationId: Int!): Membership!
      @requireSignedIn
    cancelJoinRequest: Boolean! @requireSignedIn
  }
`
