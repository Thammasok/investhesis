// Exits 3 with a message when an E2E run is active (scripts/lib/e2e-lock.ts), so `pnpm test` and
// `pnpm test:report:unit` do not start the unit suites beside it (test-gate.md). On battery it prints a warning. Usage: node scripts/no-e2e-run.mjs <tool>
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { EXIT_E2E_ACTIVE, busyMessage, findE2eRun } from './lib/e2e-lock.ts'
import { powerWarnings } from './lib/power.ts'

const run = findE2eRun(join(dirname(fileURLToPath(import.meta.url)), '..'))
if (run) {
  console.error(busyMessage(process.argv[2] ?? 'test', run))
  process.exit(EXIT_E2E_ACTIVE)
}
// The unit suites take minutes too: warn on battery, where a closed lid sleeps and fails them on
// timeouts, and in Low Power Mode, which slows them (AI-R7).
for (const warning of powerWarnings(process.argv[2] ?? 'test')) console.warn(`\n${warning}\n`)
