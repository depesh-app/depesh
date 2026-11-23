import path from 'node:path'
import { defineConfig } from 'vitest/config'

// Unit tests for pure modules only; the app itself is checked in the browser.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
  resolve: {
    alias: {
      '@': path.resolve(new URL('./src', import.meta.url).pathname),
    },
  },
})
