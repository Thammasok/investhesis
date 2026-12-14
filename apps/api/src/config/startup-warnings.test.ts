import { describe, expect, it } from 'vitest'
import { startupWarnings } from './startup-warnings.ts'

const base = { env: 'development', authMode: 'supabase', mockUser: undefined, aiKeySecret: undefined } as const

describe('startupWarnings', () => {
  it('TC-U-3020: warns when there is no secret outside production', () => {
    for (const env of ['development', 'test'] as const) {
      const out = startupWarnings({ ...base, env })
      expect(out).toHaveLength(1)
      expect(out[0]?.msg.startsWith('AI_KEY_SECRET is not set')).toBe(true)
    }
  })

  it('TC-U-3021: no AI warning with a secret, or in production', () => {
    expect(startupWarnings({ ...base, aiKeySecret: Buffer.alloc(32) })).toEqual([])
    expect(startupWarnings({ ...base, env: 'production', aiKeySecret: Buffer.alloc(32) })).toEqual([])
    expect(startupWarnings({ ...base, env: 'production' })).toEqual([])
  })

  it('TC-U-3022: the mock-auth warning keeps its text and fields', () => {
    const id = '0192f0a0-0000-7000-8000-000000000001'
    const out = startupWarnings({
      ...base,
      aiKeySecret: Buffer.alloc(32),
      authMode: 'mock',
      mockUser: { id, email: undefined, displayName: undefined },
    })
    expect(out).toEqual([{ msg: 'AUTH_MODE=mock: every request runs as the env user', fields: { userId: id } }])
  })

  it('TC-U-3023: warnings hold no secret', () => {
    const secret = Buffer.alloc(32, 0xab)
    const text = JSON.stringify(startupWarnings({ ...base, aiKeySecret: secret, authMode: 'mock' }))
    expect(text).not.toContain(secret.toString('base64'))
    expect(text).not.toContain(secret.toString('hex'))
  })
})
