import { defineConfig } from 'vitest/config'

// Integration tests run against the docker-compose Postgres in a dedicated `depesh_test` DB,
// recreated and migrated by globalSetup. The dev DB is never touched.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    globalSetup: ['./test/global-setup.ts'],
    setupFiles: ['./test/setup-env.ts'],
    fileParallelism: false,
  },
})
