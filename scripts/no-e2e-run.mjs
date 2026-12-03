// Exits 3 with a message when an E2E run is active (scripts/lib/e2e-lock.ts), so `pnpm test` and
// `pnpm test:report:unit` do not start the unit suites beside it (test-gate.md). Usage: node scripts/no-e2e-run.mjs <tool>
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { EXIT_E2E_ACTIVE, busyMessage, findE2eRun } from './lib/e2e-lock.ts'

const run = findE2eRun(join(dirname(fileURLToPath(import.meta.url)), '..'))
if (run) {
  console.error(busyMessage(process.argv[2] ?? 'test', run))
  process.exit(EXIT_E2E_ACTIVE)
}
