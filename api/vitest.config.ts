import path from 'node:path'

import { defineConfig } from 'vitest/config'

import { cedarVitestPreset } from '@cedarjs/vite/api'

export default defineConfig({
  plugins: [cedarVitestPreset()],
  resolve: {
    // scripts/ import api code as `api/src/...`
    alias: { 'api/src': path.resolve(import.meta.dirname, 'src') },
  },
  test: {
    globals: true,
    // scripts/ that change production data are tested too
    dir: path.resolve(import.meta.dirname, '..'),
    include: ['api/src/**/*.test.{js,ts}', 'scripts/**/*.test.{js,ts}'],
  },
})
