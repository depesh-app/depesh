import path from 'node:path'
import process from 'node:process'
import { sentryVitePlugin } from '@sentry/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

const server = 'http://localhost:3400'

export default defineConfig({
  build: {
    // Maps are emitted only for the Sonar upload, which deletes them: none ship to users.
    sourcemap: process.env.SENTRY_AUTH_TOKEN ? 'hidden' : false,
  },
  plugins: [
    vue(),
    tailwindcss(),
    // Uploads the source maps to Sonar (Sentry-compatible) so web errors show the original code; skipped without a token.
    process.env.SENTRY_AUTH_TOKEN
      ? sentryVitePlugin({
          url: process.env.SENTRY_URL,
          org: process.env.SENTRY_ORG,
          project: process.env.SENTRY_PROJECT,
          authToken: process.env.SENTRY_AUTH_TOKEN,
          release: { name: process.env.VITE_SENTRY_RELEASE },
          sourcemaps: {
            filesToDeleteAfterUpload: ['./dist/**/*.map'],
          },
        })
      : undefined,
  ],
  server: {
    port: 5185,
    strictPort: true,
    // Same origin as production: MCP clients reach /mcp, /files and OAuth discovery through the Vite server in dev.
    proxy: {
      '/api': server,
      '/mcp': server,
      '/files': server,
      '/.well-known': server,
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(new URL('./src', import.meta.url).pathname),
    },
  },
})
