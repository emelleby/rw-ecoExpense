// Define your own mock data here:
export const standard = (/* vars, { ctx, req } */) => ({
  ratesByCustomer: [
    {
      __typename: 'Rate' as const,
      id: 42,
      rateType: 'HOURLY' as const,
      rateAmount: 1000,
      description: 'Consulting',
      customerId: 1,
    },
    {
      __typename: 'Rate' as const,
      id: 43,
      rateType: 'DAILY' as const,
      rateAmount: 7500,
      description: null,
      customerId: 1,
    },
  ],
})
