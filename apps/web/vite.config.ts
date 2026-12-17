import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { configDefaults } from 'vitest/config'

/** Test files that assert a wall-clock time; see `test.projects` below. A new timing test belongs in one of them or here. */
// Files with wall-clock thresholds, plus files whose waits flaked only beside the other files on a loaded machine (they pass
// alone every time; 2026-12-14: financials-cases-dialogs, financials-tab, list-detail, relations-cases-dialogs).
const TIMING_FILES = [
  'src/features/ai-providers/ai-timing.test.tsx',
  'src/features/chains/chains-page.test.tsx',
  'src/features/chains/chains-cases-scope.test.tsx',
  'src/features/chains/chains-graph-cases-page.test.tsx',
  'src/features/chains/chains-relations-cases.test.tsx',
  'src/features/chains/chains-relations-cases-b.test.tsx',
  'src/features/chains/chains-relations-cases-timing.test.tsx',
  'src/features/chains/graph/chain-graph-model.test.ts',
  'src/features/concentration/ceo-timing.test.tsx',
  'src/features/concentration/concentration-page.test.tsx',
  'src/features/exports/export-menu.test.tsx',
  'src/features/financials/financials-timing.test.tsx',
  'src/features/financials/financials-cases-dialogs.test.tsx',
  'src/features/financials/financials-tab.test.tsx',
  'src/features/lists/list-detail.test.tsx',
  'src/features/notes/notes-cases-timing.test.tsx',
  'src/features/portfolios/overview/overview-cases-timing.test.tsx',
  'src/features/portfolios/portfolio-detail-timing.test.tsx',
  'src/features/relations/relations-cases-dialogs.test.tsx',
  'src/features/stock-filters/filter-toolbar.test.tsx',
  'src/features/stocks/stocks-page.test.tsx',
  'src/features/stocks/stock-table-timing.test.tsx',
  'src/features/stocks/stock-table-timing-cases.test.tsx',
  'src/features/theses/thesis-cases-page.test.tsx',
  'src/features/theses/thesis-section.test.tsx',
]

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  server: {
    port: 5173,
    // The API does not exist yet; calls to /api go to it once it does, with no CORS in dev.
    proxy: {
      '/api': { target: process.env.API_PROXY_TARGET ?? 'http://localhost:3000', changeOrigin: true, rewrite: (url) => url.replace(/^\/api/, '') },
    },
  },
  build: { sourcemap: true },
  test: {
    // A page test renders real routes; on a busy machine the 5 s default timed out tests that take 2-3 s alone.
    testTimeout: 15_000,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // The files with wall-clock thresholds (regroup, sort, render times) run in their own project after every other
    // file, one file at a time, so they measure the code and not a hundred jsdom files running beside them on the same
    // CPUs: TC-U-937 measured a p95 of 70-82 ms alone and 200-243 ms in the full parallel run (test-speed T-010). The
    // thresholds are unchanged; this is the web counterpart of the E2E `final` project.
    projects: [
      { extends: true, test: { name: 'web', exclude: [...TIMING_FILES, ...configDefaults.exclude], sequence: { groupOrder: 0 } } },
      { extends: true, test: { name: 'web-timing', include: TIMING_FILES, fileParallelism: false, sequence: { groupOrder: 1 } } },
    ],
    // `pnpm test:coverage`: the auth feature must stay at or above 90 % of lines (user-auth T-008) and
    // the features as a whole at or above 70 % (stock-lists T-013), the portfolio overview at or above 90 % (portfolio-overview T-005) and the i18n layer at or above 90 % (i18n T-008).
    coverage: {
      provider: 'v8',
      include: ['src/features/**', 'src/i18n/**'],
      exclude: ['src/**/*.test.{ts,tsx}'],
      reporter: ['text'],
      thresholds: { 'src/features/auth/**': { lines: 90 }, 'src/features/**': { lines: 70 }, 'src/features/portfolios/overview/**': { lines: 90 }, 'src/i18n/**': { lines: 90 } },
    },
  },
})
