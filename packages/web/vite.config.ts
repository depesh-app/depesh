import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

const server = 'http://localhost:3400'

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  server: {
    port: 5185,
    strictPort: true,
    // Same origin as production: MCP clients reach /mcp, /files and OAuth discovery through the Vite server in dev.
    proxy: { '/api': server, '/mcp': server, '/files': server, '/.well-known': server },
  },
  resolve: {
    alias: {
      '@': path.resolve(new URL('./src', import.meta.url).pathname),
    },
  },
})
