// @ts-check
import sitemap from '@astrojs/sitemap'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'astro/config'

export default defineConfig({
  site: 'https://depesh.app',
  server: { port: 5186 },
  devToolbar: { enabled: false },
  // Canonical URLs have no trailing slash; keeps the sitemap and <link rel=canonical> identical.
  trailingSlash: 'never',
  integrations: [
    sitemap({
      i18n: { defaultLocale: 'en', locales: { en: 'en', fr: 'fr' } },
    }),
  ],
  build: { inlineStylesheets: 'always', format: 'file' },
  vite: {
    plugins: [
      tailwindcss(),
    ],
    server: { strictPort: true },
  },
})
