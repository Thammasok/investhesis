import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { activeE2eRun, busyMessage, commandOfPid, findE2eRun, holdLock, LOCK_FILE, lockText } from './e2e-lock.ts'

const RUN = { pid: 4242, startedAt: '2026-12-04T04:40:37.000Z' }
const PLAYWRIGHT = 'node node_modules/@playwright/test/cli.js test --config e2e/playwright.config.ts'

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'e2e-lock-'))
  mkdirSync(join(root, 'e2e/.output'), { recursive: true })
  return root
}

describe('activeE2eRun', () => {
  it('TC-U-1218: a lock naming a live Playwright process is an active run', () => {
    // Arrange
    const commandOf = (pid: number) => (pid === RUN.pid ? PLAYWRIGHT : null)

    // Act
    const run = activeE2eRun(lockText(RUN), commandOf)

    // Assert
    expect(run).toEqual(RUN)
  })

  it('TC-U-1219: no lock, a dead PID or a PID reused by another program is not a run', () => {
    // Arrange
    const dead = () => null
    const reused = () => '/usr/bin/vim notes.txt'

    // Act
    const results = [activeE2eRun(null, () => PLAYWRIGHT), activeE2eRun(lockText(RUN), dead), activeE2eRun(lockText(RUN), reused)]

    // Assert
    expect(results).toEqual([null, null, null])
  })

  it.each([
    ['not JSON', 'pid=4242'],
    ['JSON null', 'null'],
    ['no pid', '{"startedAt":"2026-12-04T04:40:37.000Z"}'],
    ['a string pid', '{"pid":"4242","startedAt":"x"}'],
    ['pid 0', '{"pid":0,"startedAt":"x"}'],
    ['a fractional pid', '{"pid":1.5,"startedAt":"x"}'],
    ['no start time', '{"pid":4242}'],
  ])('TC-U-1220: a lock with %s is ignored and never probes a process', (_label, text) => {
    // Arrange
    const probed: number[] = []
    const commandOf = (pid: number) => (probed.push(pid), PLAYWRIGHT)

    // Act
    const run = activeE2eRun(text, commandOf)

    // Assert
    expect(run).toBeNull()
    expect(probed).toEqual([])
  })

  it('TC-U-1221: the refusal names the tool, the PID, the start time and the lock file', () => {
    // Act
    const message = busyMessage('test:quick', RUN)

    // Assert
    expect(message).toContain('test:quick: an E2E run is active (Playwright PID 4242, started 2026-12-04T04:40:37.000Z)')
    expect(message).toContain(LOCK_FILE)
  })
})

describe('lock file I/O', () => {
  it('TC-U-1222: holdLock writes this process into the lock and its release removes it', () => {
    // Arrange
    const root = tempRoot()

    // Act
    const release = holdLock(root, 4242, new Date(RUN.startedAt))
    const written = readFileSync(join(root, LOCK_FILE), 'utf8')
    release()

    // Assert
    expect(JSON.parse(written)).toEqual(RUN)
    expect(findE2eRun(root)).toBeNull()
    expect(() => readFileSync(join(root, LOCK_FILE))).toThrow()
  })

  it('TC-U-1222: a release leaves a lock that another run has taken over', () => {
    // Arrange
    const root = tempRoot()
    const release = holdLock(root, 4242)
    writeFileSync(join(root, LOCK_FILE), lockText({ pid: 5151, startedAt: RUN.startedAt }))

    // Act
    release()

    // Assert
    expect(JSON.parse(readFileSync(join(root, LOCK_FILE), 'utf8')).pid).toBe(5151)
  })

  it('TC-U-1223: the real process probe finds this process and nothing for a PID that is not running', () => {
    // Act
    const self = commandOfPid(process.pid)
    const none = commandOfPid(2 ** 22 + 1)

    // Assert
    expect(self).toMatch(/node/)
    expect(none).toBeNull()
  })

  it('TC-U-1223: a lock left by a crashed run (dead PID) does not block', () => {
    // Arrange
    const root = tempRoot()
    writeFileSync(join(root, LOCK_FILE), lockText({ pid: 2 ** 22 + 1, startedAt: RUN.startedAt }))

    // Act
    const run = findE2eRun(root)

    // Assert
    expect(run).toBeNull()
  })
})
