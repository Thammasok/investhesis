import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createCheckLimiter } from './check-limiter.ts'

describe('check limiter', () => {
  it('TC-A-2905 allows 10 in a rolling minute, refuses the 11th with a Retry-After, frees the slot at 60 s', () => {
    let t = 1_000_000
    const lim = createCheckLimiter(() => new Date(t))
    for (let i = 0; i < 10; i++) {
      expect(lim.take('a')).toEqual({ ok: true })
      t += 3_000
    }
    expect(lim.take('a')).toEqual({ ok: false, retryAfterSeconds: 30 })
    expect(lim.take('b')).toEqual({ ok: true })
    t = 1_000_000 + 59_999
    expect(lim.take('a').ok).toBe(false)
    t = 1_000_000 + 60_000
    expect(lim.take('a')).toEqual({ ok: true })
  })

  it('TC-A-2934 Retry-After stays within 1..60 seconds', () => {
    let t = 0
    const lim = createCheckLimiter(() => new Date(t))
    for (let i = 0; i < 10; i++) lim.take('a')
    const r = lim.take('a')
    expect(r).toEqual({ ok: false, retryAfterSeconds: 60 })
    t = 59_999
    expect(lim.take('a')).toEqual({ ok: false, retryAfterSeconds: 1 })
  })

  it('TC-U-2937 windows: 10 pass, the 11th waits, 59,999 ms refused, 60,000 ms passes, users are independent', () => {
    let t = 5_000
    const lim = createCheckLimiter(() => new Date(t))
    const start = t
    for (let i = 0; i < 10; i++) expect(lim.take('a')).toEqual({ ok: true })
    expect(lim.take('a')).toEqual({ ok: false, retryAfterSeconds: 60 })
    expect(lim.take('b')).toEqual({ ok: true })
    t = start + 59_999
    expect(lim.take('a')).toEqual({ ok: false, retryAfterSeconds: 1 })
    t = start + 60_000
    expect(lim.take('a')).toEqual({ ok: true })
    t = start + 5 * 60_000
    expect(lim.take('a')).toEqual({ ok: true })
  })

  // F-AI-1: the limiter keeps a map entry per investor forever. Its size is not observable from outside,
  // so the case reads the source for an eviction (`delete`) of idle users.
  it.fails('TC-U-2937 [F-AI-1] an idle investor entry is dropped so the map does not grow with idle users', () => {
    const source = readFileSync(new URL('./check-limiter.ts', import.meta.url), 'utf8')
    expect(source).toMatch(/taken\.delete\(/)
  })
})
