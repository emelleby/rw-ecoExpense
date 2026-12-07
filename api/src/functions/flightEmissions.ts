// api/src/functions/flightEmissions.ts
import axios from 'axios'

import { clerkAuthDecoder as authDecoder } from '@redwoodjs/auth-clerk-api'
import { useRequireAuth } from '@redwoodjs/graphql-server'

import { getCurrentUser, hasRole } from 'src/lib/auth'

/**
 * This function proxies requests to the flight emissions calculation API
 * to avoid CORS issues when calling the API directly from the frontend.
 */
const flightEmissionsHandler = async (
  event: { httpMethod: string; body: string },
  _context: unknown
) => {
  // The upstream API is paid for: active members only
  if (!hasRole(['admin', 'member', 'superuser'])) {
    return { statusCode: 401, body: 'Unauthorized' }
  }

  try {
    // Parse the request body
    const requestBody = JSON.parse(event.body || '{}')
    // Forward the request to the external API
    const response = await axios.post(
      'https://g-flightapi-318955611692.europe-north1.run.app/api/v1/calculate-emissions',
      requestBody,
      {
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
      }
    )

    // Return the response
    return {
      statusCode: response.status,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(response.data),
    }
  } catch (error) {
    console.error('Error in flight emissions proxy:', error.message)

    let statusCode = 500
    let errorMessage = 'Internal server error'

    if (axios.isAxiosError(error) && error.response) {
      statusCode = error.response.status
      errorMessage = error.response.data?.message || error.message
    }

    return {
      statusCode,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        error: errorMessage,
        stack: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      }),
    }
  }
}

export const handler = useRequireAuth({
  handlerFn: flightEmissionsHandler,
  getCurrentUser,
  authDecoder,
})
