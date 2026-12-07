export const schema = gql`
  type ExpenseValidationError {
    message: String!
  }

  union ExpenseResult = Expense | ExpenseValidationError

  type Expense {
    id: Int!
    categoryId: Int!
    category: ExpenseCategory!
    amount: Float!
    currency: String!
    exchangeRate: Float!
    nokAmount: Float!
    date: DateTime!
    description: String
    kilometers: Float!
    fuelType: String!
    fuelAmountLiters: Float!
    sectorId: Int
    Sector: Sector
    supplierId: Int
    supplier: Supplier
    tripId: Int!
    trip: Trip!
    projectId: Int
    project: Project
    userId: Int!
    user: User!
    scope1Co2Emissions: Float!
    scope2Co2Emissions: Float!
    scope3Co2Emissions: Float!
    totalCo2Emissions: Float! # New computed field
    kwh: Float!
    scope3CategoryId: Int!
    receipt: Receipt
    merchant: String
    flightDetails: JSON
    # Server-computed from the Trip's secondaryCurrency; deliberately absent
    # from the input types so the client cannot set them.
    secondaryCurrency: String
    secondaryExchangeRate: Float
    secondaryAmount: Float
  }

  type Query {
    expenses: [Expense!]! @requireAuth
    expense(id: Int!): Expense @requireAuth
  }

  input CreateExpenseInput {
    categoryId: Int!
    amount: Float!
    currency: String!
    exchangeRate: Float!
    nokAmount: Float!
    date: DateTime!
    description: String
    kilometers: Float!
    fuelType: String!
    fuelAmountLiters: Float!
    sectorId: Int
    supplierId: Int
    tripId: Int!
    projectId: Int
    scope1Co2Emissions: Float!
    scope2Co2Emissions: Float!
    scope3Co2Emissions: Float!
    kwh: Float!
    scope3CategoryId: Int!
    receipt: ReceiptInput
    merchant: String
    flightDetails: JSON
  }

  input UpdateExpenseInput {
    categoryId: Int
    amount: Float
    currency: String
    exchangeRate: Float
    nokAmount: Float
    date: DateTime
    description: String
    kilometers: Float
    fuelType: String
    fuelAmountLiters: Float
    sectorId: Int
    supplierId: Int
    tripId: Int
    projectId: Int
    scope1Co2Emissions: Float
    scope2Co2Emissions: Float
    scope3Co2Emissions: Float
    kwh: Float
    scope3CategoryId: Int
    receipt: ReceiptInput
    merchant: String
    flightDetails: JSON
  }

  type Mutation {
    createExpense(input: CreateExpenseInput!): Expense! @requireAuth
    updateExpense(id: Int!, input: UpdateExpenseInput!): ExpenseResult!
      @requireAuth
    deleteExpense(id: Int!): ExpenseResult! @requireAuth
  }
`
