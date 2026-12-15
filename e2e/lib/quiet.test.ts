import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FINAL_SPECS } from './projects.ts'
import { bestOf, busyShare, isQuiet, QUIET_BUSY_SHARE, type CpuTimes } from './quiet.ts'

const t = (busy: number, idle: number): CpuTimes => ({ user: busy, nice: 0, sys: 0, idle, irq: 0 })

describe('quiet machine guard for the wall-clock specs', () => {
  it('busyShare is the busy part of all cores between two readings', () => {
    expect(busyShare([t(0, 0), t(0, 0)], [t(100, 900), t(300, 700)])).toBeCloseTo(0.2)
    expect(busyShare([t(50, 50)], [t(50, 50)])).toBe(0)
    expect(busyShare([], [t(10, 10)])).toBe(0)
  })

  it('isQuiet needs the last samples in a row at or under the limit', () => {
    expect(isQuiet([0.05])).toBe(false)
    expect(isQuiet([0.05, QUIET_BUSY_SHARE + 0.01, 0.05])).toBe(false)
    expect(isQuiet([QUIET_BUSY_SHARE, QUIET_BUSY_SHARE, 0.05])).toBe(true)
  })

  it('every final timing spec waits for a quiet machine before it measures', () => {
    const timing = FINAL_SPECS.filter((f) => f !== 'zz-api-logs.spec.ts')
    const missing = timing.filter((f) => !readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').includes('waitForQuietMachine('))
    expect(missing).toEqual([])
  })
})

describe('bestOf', () => {
  const quietly = { wait: async () => undefined }
  it('bestOf stops at the first round within budget and returns its figures', async () => {
    const seen: number[] = []
    const figures = await bestOf('t', async (round) => (seen.push(round), [300, 150, 100][round - 1]!), (ms) => ms < 200, quietly)
    expect(figures).toBe(150)
    expect(seen).toEqual([1, 2])
  })
  it('bestOf a slowdown misses every round and the last figures come back for the assertion', async () => {
    let waits = 0
    const figures = await bestOf('t', async (round) => 300 + round, (ms) => ms < 200, { wait: async () => void waits++ })
    expect(figures).toBe(303)
    expect(waits).toBe(2)
  })
  it('bestOf one round within budget needs no wait', async () => {
    let waits = 0
    expect(await bestOf('t', async () => 10, () => true, { wait: async () => void waits++ })).toBe(10)
    expect(waits).toBe(0)
  })
})
