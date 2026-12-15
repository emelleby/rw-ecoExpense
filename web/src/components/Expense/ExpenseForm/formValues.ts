/** Fields every amount-based expense form reads and writes through formMethods */
export interface BaseExpenseFormValues {
  date: Date | string
  tripId: number
  description: string
  merchant: string
  amount: number
  currency: string
  nokAmount: number
  // Typing in the rate field stores the cleaned-up text as is
  exchangeRate: number | string
}
