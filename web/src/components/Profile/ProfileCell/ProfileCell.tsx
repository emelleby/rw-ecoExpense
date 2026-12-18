import { useEffect, useState } from 'react'

import type {
  FindUserByIdForProfile,
  FindUserByIdForProfileVariables,
} from 'types/graphql'

import type { CellSuccessProps, CellFailureProps } from '@cedarjs/web'

import Address from 'src/components/Profile/Address/Address'
import BankDetails from 'src/components/Profile/BankDetails/BankDetails'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from 'src/components/ui/Card'
import PageLoading from 'src/components/ui/PageLoading'

import Customers from '@/components/Profile/Customers/Customers'

export const QUERY = gql`
  query FindUserByIdForProfile($id: Int!) {
    user: user(id: $id) {
      id
      homeAddress
      workAddress
      homeLatitude
      homeLongitude
      workLatitude
      workLongitude
      bankAccount
      iban
      swiftBic
      internationalAccountName
      internationalBankAddress
    }
  }
`

export const Loading = PageLoading

export const Empty = () => <div>Empty</div>

export const Failure = ({
  error,
}: CellFailureProps<FindUserByIdForProfileVariables>) => (
  <div style={{ color: 'red' }}>Error: {error?.message}</div>
)

export const Success = ({ user }: CellSuccessProps<FindUserByIdForProfile>) => {
  const [isLoaded, setIsLoaded] = useState(false)
  const [mapError, setMapError] = useState<string | null>(null)

  // Load the Google Maps API script
  useEffect(() => {
    // Check if the script is already loaded
    if (window.google && window.google.maps) {
      setIsLoaded(true)
      return
    }

    // Define a global callback function for Google Maps to call when loaded
    window.initMap = () => {
      console.log('Google Maps API loaded via callback')
      setIsLoaded(true)
    }

    // Use the environment variable directly
    const apiKey = process.env.REDWOOD_ENV_GOOGLE_MAPS_API_KEY

    if (!apiKey) {
      setMapError('Google Maps API key is missing')
      return
    }

    // Create a script element to load the Google Maps API with loading=async parameter
    const script = document.createElement('script')
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places,marker&loading=async&callback=initMap`
    script.async = true
    script.defer = true
    script.onerror = (error) => {
      console.error('Failed to load Google Maps API:', error)
      setMapError('Failed to load Google Maps API')
    }

    document.head.appendChild(script)
    // ponytail: no cleanup — deleting window.initMap while the script is still
    // in flight makes Google call an undefined callback. The script is loaded
    // once per page, so leaving it is the whole fix.
  }, [])

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-gradient-blue-green w-fit">
            Address Information
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Address user={user} isLoaded={isLoaded} mapError={mapError} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-gradient-blue-green w-fit">
            Bank Details
          </CardTitle>
        </CardHeader>
        <CardContent>
          <BankDetails user={user} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-gradient-blue-green w-fit">
            Customers
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Customers />
        </CardContent>
      </Card>
    </div>
  )
}
