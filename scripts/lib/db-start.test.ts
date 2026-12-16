import { describe, expect, it } from 'vitest'
import { startWithRecovery } from './db-start.ts'

function run(failures: number) {
  const calls: string[] = []
  let left = failures
  const start = () => {
    calls.push('start')
    if (left-- > 0) throw new Error('conflict')
  }
  const stop = () => void calls.push('stop')
  const logs: string[] = []
  const go = () => startWithRecovery(start, stop, (l) => logs.push(l))
  return { calls, logs, go }
}

describe('startWithRecovery', () => {
  it('TC-U-1233: a start that works runs once, with no stop', () => {
    const r = run(0)
    r.go()
    expect(r.calls).toEqual(['start'])
    expect(r.logs).toEqual([])
  })

  it('TC-U-1234: a failed start is followed by one stop and one more start, and says so', () => {
    const r = run(1)
    r.go()
    expect(r.calls).toEqual(['start', 'stop', 'start'])
    expect(r.logs).toHaveLength(1)
  })

  it('TC-U-1235: a second failure is thrown, with no third try', () => {
    const r = run(2)
    expect(r.go).toThrow('conflict')
    expect(r.calls).toEqual(['start', 'stop', 'start'])
  })
})
