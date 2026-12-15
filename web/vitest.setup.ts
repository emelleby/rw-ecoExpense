/**
 * Test setup for the web side (see `test` in vite.config.ts).
 */
import '@testing-library/jest-dom/vitest'

import type React from 'react'

import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

afterEach(() => {
  // Globals are on, but testing-library only auto-cleans when it sees them at
  // import time, so clean up explicitly.
  cleanup()
})

// jsdom has no matchMedia; responsive hooks (e.g. the sidebar's useIsMobile)
// need it. Report a desktop-sized, non-matching viewport.
if (!window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  })
}

// Components call Clerk hooks directly, which throw outside <ClerkProvider>.
// Provide a signed-in test user instead of a real Clerk instance.
vi.mock('@clerk/clerk-react', async (importOriginal) => {
  const user = {
    id: 'user_test',
    firstName: 'Test',
    lastName: 'User',
    fullName: 'Test User',
    imageUrl: '',
    primaryEmailAddress: { emailAddress: 'test@example.com' },
    emailAddresses: [{ emailAddress: 'test@example.com' }],
    publicMetadata: {},
    unsafeMetadata: {},
    reload: vi.fn(() => Promise.resolve()),
    update: vi.fn(() => Promise.resolve()),
  }
  const Passthrough = ({ children }: { children?: React.ReactNode }) =>
    children ?? null

  return {
    ...(await importOriginal<typeof import('@clerk/clerk-react')>()),
    ClerkProvider: Passthrough,
    SignedIn: Passthrough,
    SignedOut: () => null,
    SignInButton: Passthrough,
    UserButton: () => null,
    useUser: () => ({ isLoaded: true, isSignedIn: true, user }),
    useAuth: () => ({
      isLoaded: true,
      isSignedIn: true,
      userId: user.id,
      getToken: vi.fn(() => Promise.resolve('test-token')),
      signOut: vi.fn(),
    }),
    useClerk: () => ({ signOut: vi.fn(), openSignIn: vi.fn() }),
  }
})

// The Google Maps web components ship untranspiled ES modules that Jest
// cannot load in jsdom; tests don't exercise the map widgets.
vi.mock('@googlemaps/extended-component-library/react', () => ({
  APILoader: () => null,
  PlacePicker: () => null,
}))

// pdfjs-dist is untranspiled ESM and its worker is imported with Vite's `?url`
// suffix, which jsdom cannot run. ReceiptPreview is reachable from
// Routes.tsx, so without a stub the whole route table (`routes.*`) fails to build.
vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: {},
  getDocument: vi.fn(() => ({
    promise: new Promise(() => {}), // never resolves: preview stays in its loading state
    destroy: vi.fn(),
  })),
}))
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({
  default: 'pdf.worker.min.mjs',
}))
