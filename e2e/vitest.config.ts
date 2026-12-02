import { defineConfig } from 'vitest/config'

/** The pure helpers of the E2E suite and of the root scripts (test-speed): node, no browser, no stack. Run by the root `pnpm test`. */
export default defineConfig({
  test: {
    root: import.meta.dirname,
    include: ['lib/**/*.test.ts', '../scripts/lib/**/*.test.ts'],
    environment: 'node',
  },
})
