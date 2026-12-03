// The E2E run lock (test-gate.md, "Never beside an E2E run"). A Playwright run (`pnpm test:e2e`, test:quick's E2E
// step, a direct `playwright test`) writes LOCK_FILE in its global setup and removes it when it ends. The unit suites
// and test:quick refuse to start while it names a live Playwright process: run beside four browser workers, their
// servers and Postgres, the Vitest suites ran 5-8x slower and failed on 5 s timeouts and wall-clock thresholds.
//
// A run that crashed or was killed leaves the file behind; its PID is then dead, or reused by a process that is not
// Playwright, so the lock counts as stale and is ignored. The decision is pure (`activeE2eRun`); the I/O around it is
// kept in the small functions below it.
import { spawnSync } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Relative to the repo root; e2e/.output/ is git-ignored. */
export const LOCK_FILE = 'e2e/.output/e2e-run.lock'

/** test:quick's exit code when it refuses to start beside an E2E run (0 pass, 1 a run failed, 2 bad ref). */
export const EXIT_E2E_ACTIVE = 3

export type E2eRun = { pid: number; startedAt: string }

export function lockText(run: E2eRun): string {
  return `${JSON.stringify(run)}\n`
}

/**
 * The E2E run the lock names, or null when there is none: no file, a file that does not parse, or a PID whose process
 * is gone (`commandOf` gives null) or is not Playwright (the PID was reused after a crash).
 */
export function activeE2eRun(text: string | null, commandOf: (pid: number) => string | null): E2eRun | null {
  if (text === null) return null
  let run: unknown
  try {
    run = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof run !== 'object' || run === null) return null
  const { pid, startedAt } = run as Record<string, unknown>
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0 || typeof startedAt !== 'string') return null
  const command = commandOf(pid)
  return command !== null && /playwright/i.test(command) ? { pid, startedAt } : null
}

export function busyMessage(tool: string, run: E2eRun): string {
  return [
    `${tool}: an E2E run is active (Playwright PID ${run.pid}, started ${run.startedAt}).`,
    'The unit suites must not run beside it: the shared CPU and database make them time out (test-gate.md).',
    `Wait for it to finish, or stop it. If no E2E run is going, delete ${LOCK_FILE}.`,
  ].join('\n')
}

// --- I/O --------------------------------------------------------------------------------------------------------------

/** The command line of a running process, or null when there is none (`ps` exits non-zero for an unknown PID). */
export function commandOfPid(pid: number): string | null {
  const ps = spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' })
  const command = ps.status === 0 ? ps.stdout.trim() : ''
  return command === '' ? null : command
}

export function readLock(root: string): string | null {
  try {
    return readFileSync(join(root, LOCK_FILE), 'utf8')
  } catch {
    return null
  }
}

export function findE2eRun(root: string): E2eRun | null {
  return activeE2eRun(readLock(root), commandOfPid)
}

/** Writes the lock for this process and returns the function that removes it (only while it is still ours). */
export function holdLock(root: string, pid = process.pid, now = new Date()): () => void {
  const path = join(root, LOCK_FILE)
  writeFileSync(path, lockText({ pid, startedAt: now.toISOString() }))
  return () => {
    const current = readLock(root)
    if (current === null) return
    try {
      if ((JSON.parse(current) as { pid?: unknown }).pid !== pid) return
    } catch {
      // Not ours to judge: a file we cannot parse is removed, since it blocks nothing anyway.
    }
    rmSync(path, { force: true })
  }
}
