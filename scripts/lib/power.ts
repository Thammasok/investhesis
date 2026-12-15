// Power state of the machine during a long test run (retrospective action AI-R7). A Mac that sleeps in the middle of
// a gate run loses it: 30-50 minutes on 2026-12-14, when the lid was closed on battery. Two measures, both macOS only
// and both no-ops elsewhere: `keepAwake` holds a `caffeinate` assertion for the life of the run, so the machine never
// idles to sleep, and `powerWarning` says so when the run starts on battery, because a closed lid on battery sleeps
// whatever assertion is held. The run is not refused on battery: with the lid open it finishes.
import { spawn, spawnSync } from 'node:child_process'

export type PowerSource = 'ac' | 'battery' | 'unknown'

/** The power source in the first line of `pmset -g batt` ("Now drawing from 'Battery Power'"); null is no output. */
export function parsePowerSource(text: string | null): PowerSource {
  const source = /Now drawing from '([^']+)'/.exec(text ?? '')?.[1]
  if (source === 'Battery Power') return 'battery'
  if (source === 'AC Power') return 'ac'
  return 'unknown'
}

/** The warning to print when a run starts on battery, or null when there is nothing to say. */
export function powerWarning(tool: string, source: PowerSource): string | null {
  if (source !== 'battery') return null
  return [
    `${tool}: the machine is on battery.`,
    'The run keeps it awake while the lid is open, but closing the lid on battery puts it to sleep and loses the run.',
    'Plug in the charger, or keep the lid open until the run ends.',
  ].join('\n')
}

/** `caffeinate` arguments: no idle sleep (-i), no system sleep on AC (-s), for as long as `pid` lives (-w). */
export function caffeinateArgs(pid: number): string[] {
  return ['-i', '-s', '-w', String(pid)]
}

// --- I/O --------------------------------------------------------------------------------------------------------------

export function readPowerSource(platform: string = process.platform): PowerSource {
  if (platform !== 'darwin') return 'unknown'
  const pmset = spawnSync('pmset', ['-g', 'batt'], { encoding: 'utf8', timeout: 5000 })
  return parsePowerSource(pmset.status === 0 ? pmset.stdout : null)
}

/**
 * Keeps the machine awake until this process ends and prints the battery warning, if any. `caffeinate` exits by itself
 * when `pid` is gone, so nothing has to stop it, and a missing `caffeinate` is ignored: the run is worth more than the
 * guard.
 */
export function guardPower(tool: string, pid: number = process.pid, platform: string = process.platform): void {
  if (platform !== 'darwin') return
  const child = spawn('caffeinate', caffeinateArgs(pid), { stdio: 'ignore', detached: true })
  child.on('error', () => undefined)
  child.unref()
  const warning = powerWarning(tool, readPowerSource(platform))
  if (warning !== null) console.warn(`\n${warning}\n`)
}
