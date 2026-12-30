import userEvent from '@testing-library/user-event'

import { render, screen, waitFor } from '@cedarjs/testing/web'

import { taxiEmission, toKilometers, travelDistanceEmission } from './constants'
import ExpenseForm from './ExpenseForm'

jest.mock('./service', () => ({
  getCurrencyConversionRate: jest.fn().mockResolvedValue(1),
}))

beforeAll(() => {
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = jest.fn(() => false)
  }
  if (!Element.prototype.setPointerCapture) {
    Element.prototype.setPointerCapture = jest.fn()
  }
  if (!Element.prototype.releasePointerCapture) {
    Element.prototype.releasePointerCapture = jest.fn()
  }
  Element.prototype.scrollIntoView = jest.fn()
})

describe('ExpenseForm travel categories', () => {
  const categories = [
    { id: 1, name: 'Accommodation' },
    { id: 2, name: 'Car - distance-based' },
    { id: 3, name: 'Fuel Expenses' },
    { id: 4, name: 'Flights' },
    { id: 5, name: 'Groceries' },
    { id: 6, name: 'Other miscellaneous' },
    { id: 25, name: 'Bus', group: 'Travel' },
    { id: 26, name: 'Train', group: 'Travel' },
    { id: 27, name: 'Ferry', group: 'Travel' },
    { id: 28, name: 'Road toll', group: 'Travel' },
    { id: 29, name: 'Rental car', group: 'Travel' },
    { id: 30, name: 'Parking', group: 'Travel' },
    { id: 31, name: 'Taxi', group: 'Travel' },
  ]

  const defaultProps = {
    trips: [{ id: 1, name: 'Business Trip 1' }],
    categories,
    onSave: jest.fn(),
    error: undefined,
    loading: false,
  }

  it('groups the new travel categories under a "Travel" optgroup', async () => {
    render(<ExpenseForm {...defaultProps} />)

    await userEvent.click(screen.getByText('Accommodation').closest('button')!)

    expect(screen.getByText('Travel')).toBeInTheDocument()
    for (const name of [
      'Bus',
      'Train',
      'Ferry',
      'Road toll',
      'Rental car',
      'Parking',
      'Taxi',
    ]) {
      expect(screen.getByText(name)).toBeInTheDocument()
    }
  })

  it('renders a distance field for Bus (distance-based emissions)', async () => {
    render(<ExpenseForm {...defaultProps} />)

    await userEvent.click(screen.getByText('Accommodation').closest('button')!)
    await userEvent.click(screen.getByText('Bus'))

    expect(await screen.findByText('Distance')).toBeInTheDocument()
    expect(screen.getByLabelText('Type')).toHaveTextContent('Local bus')
  })

  it('defaults Ferry to foot passenger', async () => {
    render(<ExpenseForm {...defaultProps} />)

    await userEvent.click(screen.getByText('Accommodation').closest('button')!)
    await userEvent.click(screen.getByText('Ferry'))

    expect(await screen.findByLabelText('Type')).toHaveTextContent(
      'Foot passenger'
    )
  })

  it('saves a decimal taxi distance in miles as km', async () => {
    const onSave = jest.fn()
    render(<ExpenseForm {...defaultProps} onSave={onSave} />)

    await userEvent.click(screen.getByText('Accommodation').closest('button')!)
    await userEvent.click(screen.getByText('Taxi'))

    await userEvent.type(await screen.findByLabelText('Distance'), '2,5')
    await userEvent.click(screen.getByLabelText('Distance unit'))
    await userEvent.click(screen.getByRole('option', { name: 'Miles' }))
    await userEvent.type(screen.getByLabelText('Amount'), '300')
    await userEvent.click(screen.getByRole('button', { name: /save/i }))

    await waitFor(() => expect(onSave).toHaveBeenCalled())
    // 2.5 miles = 4.023 km, x 0.16591 (Average, Unknown)
    expect(onSave.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        kilometers: 4.023,
        scope3Co2Emissions: 0.67,
      })
    )
  })

  it('renders no distance field for Road toll (spend-based emissions)', async () => {
    render(<ExpenseForm {...defaultProps} />)

    await userEvent.click(screen.getByText('Accommodation').closest('button')!)
    await userEvent.click(screen.getByText('Road toll'))

    expect(await screen.findByText('Amount')).toBeInTheDocument()
    expect(screen.queryByText('Distance')).not.toBeInTheDocument()
  })

  it('renders distance, car size and drivetrain for Taxi, defaulting to Average and Unknown', async () => {
    render(<ExpenseForm {...defaultProps} />)

    await userEvent.click(screen.getByText('Accommodation').closest('button')!)
    await userEvent.click(screen.getByText('Taxi'))

    expect(await screen.findByText('Distance')).toBeInTheDocument()
    expect(screen.getByLabelText('Car size')).toHaveTextContent(
      'Average (unknown size)'
    )
    expect(screen.getByLabelText('Drivetrain')).toHaveTextContent('Unknown')
  })
})

describe('taxiEmission', () => {
  it('uses the DESNZ 2026 factor for the size and drivetrain', () => {
    expect(taxiEmission(100, 'Large', 'Petrol')).toBe(26.61)
    expect(taxiEmission(100, 'Small', 'BEV')).toBe(2.71)
  })

  it('falls back to Average and Unknown, never to zero', () => {
    expect(taxiEmission(100, 'Average', 'Unknown')).toBe(16.59)
    expect(taxiEmission(100, undefined, undefined)).toBe(16.59)
    expect(taxiEmission(100, 'Huge', 'Steam')).toBe(16.59)
  })
})

describe('travelDistanceEmission', () => {
  it('uses the DESNZ 2026 factor for the option', () => {
    expect(travelDistanceEmission('Bus', 'Coach', 100)).toBe(3.95)
    expect(travelDistanceEmission('Train', 'InternationalRail', 100)).toBe(1.14)
    expect(travelDistanceEmission('Ferry', 'CarPassenger', 100)).toBe(12.93)
  })

  it('falls back to the default option for the mode', () => {
    expect(travelDistanceEmission('Bus', '', 100)).toBe(10.15)
    expect(travelDistanceEmission('Train', undefined, 100)).toBe(3.09)
    expect(travelDistanceEmission('Ferry', 'Coach', 100)).toBe(1.87)
  })
})

describe('toKilometers', () => {
  it('converts miles and keeps km', () => {
    expect(toKilometers(10, 'miles')).toBe(16.093)
    expect(toKilometers(12.5, 'km')).toBe(12.5)
  })
})
