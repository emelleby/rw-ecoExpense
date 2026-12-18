/// <reference types="vitest/config" />

import type { Plugin } from 'vite'
import { defineConfig } from 'vite'

import { cedar } from '@cedarjs/vite'

// Cedar's test plugin swaps createAuth for a mock only in web/src/auth.ts or
// auth.js. Ours is auth.tsx (it renders ClerkProvider), so do the same swap
// for it here.
const mockAuthTsx = (): Plugin => ({
  name: 'ecoexpense-mock-auth-tsx',
  enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('/web/src/auth.tsx')) {
      return null
    }
    return (
      "import { createAuthentication as createAuth } from '@cedarjs/testing/auth'\n" +
      code.replace(
        /(^\s*import\s*{[^}]*?)(\bcreateAuth\b)(,?)([^}]*})/m,
        '$1$4'
      )
    )
  },
})

export default defineConfig(({ mode }) => ({
  plugins: [cedar({ mode }), mode === 'test' && mockAuthTsx()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    // Enables global test APIs like describe, it, expect
    globals: true,
  },
}))
