// Fixed colors for the core categories so they look the same everywhere.
const CORE = {
  Accommodation: 'hsl(var(--chart-1))',
  'Car - distance-based': 'hsl(var(--chart-2))',
  'Fuel Expenses': 'hsl(var(--chart-3))',
  Flights: 'hsl(var(--chart-4))',
  Groceries: 'hsl(var(--chart-5))',
  'Other miscellaneous': 'hsl(var(--chart-6))',
} as Record<string, string>

// Every other category gets a color spread around the hue wheel by the golden
// angle, so any number of categories stay distinct.
// ponytail: assigned by sorted-name position within the given list, so a color
// can shift when a trip gains a category; hash the name if that ever matters.
export function categoryColors(categories: string[]): Record<string, string> {
  const extras = categories.filter((c) => !CORE[c]).sort()
  return {
    ...CORE,
    ...Object.fromEntries(
      extras.map((c, i) => [c, `hsl(${(i * 137.5 + 20) % 360} 65% 50%)`])
    ),
  }
}
