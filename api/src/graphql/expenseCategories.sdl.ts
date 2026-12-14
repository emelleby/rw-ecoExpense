export const schema = gql`
  type ExpenseCategory {
    id: Int!
    name: String!
    group: String
  }

  type Query {
    expenseCategories: [ExpenseCategory!]! @requireAuth
    expenseCategory(id: Int!): ExpenseCategory @requireAuth
  }

  input CreateExpenseCategoryInput {
    name: String!
    norName: String!
  }

  input UpdateExpenseCategoryInput {
    name: String
    norName: String
  }

  type Mutation {
    createExpenseCategory(input: CreateExpenseCategoryInput!): ExpenseCategory!
      @requireAuth(roles: ["superuser"])
    updateExpenseCategory(
      id: Int!
      input: UpdateExpenseCategoryInput!
    ): ExpenseCategory! @requireAuth(roles: ["superuser"])
    deleteExpenseCategory(id: Int!): ExpenseCategory!
      @requireAuth(roles: ["superuser"])
  }
`
