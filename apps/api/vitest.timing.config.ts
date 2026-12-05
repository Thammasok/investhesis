import { defineConfig } from 'vitest/config'

// The wall-clock tests (`*.timing.test.ts`), one file at a time and after the main suite has finished.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.timing.test.ts', 'test/**/*.timing.test.ts'],
    fileParallelism: false,
  },
})
