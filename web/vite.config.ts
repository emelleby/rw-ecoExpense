import type { UserConfig } from 'vite'
import { defineConfig } from 'vite'

import { cedar } from '@cedarjs/vite'

const viteConfig: UserConfig = {
  plugins: [cedar()],
}

export default defineConfig(viteConfig)
