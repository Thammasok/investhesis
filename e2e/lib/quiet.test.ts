import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FINAL_SPECS } from './projects.ts'
import { busyShare, isQuiet, QUIET_BUSY_SHARE, type CpuTimes } from './quiet.ts'

const t = (busy: number, idle: number): CpuTimes => ({ user: busy, nice: 0, sys: 0, idle, irq: 0 })

describe('quiet machine guard for the wall-clock specs', () => {
  it('busyShare is the busy part of all cores between two readings', () => {
    expect(busyShare([t(0, 0), t(0, 0)], [t(100, 900), t(300, 700)])).toBeCloseTo(0.2)
    expect(busyShare([t(50, 50)], [t(50, 50)])).toBe(0)
    expect(busyShare([], [t(10, 10)])).toBe(0)
  })

  it('isQuiet needs the last samples in a row at or under the limit', () => {
    expect(isQuiet([0.05])).toBe(false)
    expect(isQuiet([0.05, 0.3, 0.05])).toBe(false)
    expect(isQuiet([0.3, QUIET_BUSY_SHARE, 0.05])).toBe(true)
  })

  it('every final timing spec waits for a quiet machine before it measures', () => {
    const timing = FINAL_SPECS.filter((f) => f !== 'zz-api-logs.spec.ts')
    const missing = timing.filter((f) => !readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').includes('waitForQuietMachine('))
    expect(missing).toEqual([])
  })
})
