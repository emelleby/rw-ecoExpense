export const schema = gql`
  type ExpenseCategory {
    id: Int!
    name: String!
    group: String
    expenses: [Expense]!
  }

  type Query {
    expenseCategories: [ExpenseCategory!]! @requireAuth
    expenseCategory(id: Int!): ExpenseCategory @requireAuth
  }

  input CreateExpenseCategoryInput {
    name: String!
  }

  input UpdateExpenseCategoryInput {
    name: String
  }

  type Mutation {
    createExpenseCategory(input: CreateExpenseCategoryInput!): ExpenseCategory!
      @requireAuth(roles: ["superuser"])
    updateExpenseCategory(
      id: Int!
      input: UpdateExpenseCategoryInput!
    ): ExpenseCategory! @requireAuth(roles: ["superuser"])
    deleteExpenseCategory(id: Int!): ExpenseCategory! @requireAuth(roles: ["superuser"])
  }
`
