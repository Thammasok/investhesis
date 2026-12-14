import { describe, expect, it } from 'vitest'
import { loadConfig } from '../../apps/api/src/config/env.ts'
import { baseEnv } from '../../apps/api/test/env.ts'
import { isValidSecret, planDevSecret, readSecret, SECRET_FILE, secretFileText } from './dev-secret.ts'

const b64 = (n: number, fill = 1) => Buffer.alloc(n, fill).toString('base64')
const VALID = b64(32)

describe('isValidSecret', () => {
  it('TC-U-3000: agrees with the API rule for every fixture', () => {
    // Arrange
    const fixtures: [string, boolean][] = [
      [VALID, true],
      [VALID.replace(/=+$/, ''), true],
      [b64(31), false],
      [b64(33), false],
      [VALID.replace('/', '_').replace('+', '-') + '-_', false],
      ['AQ== AQ', false],
    ]
    for (const [value, expected] of fixtures) {
      // Act
      const mine = isValidSecret(value)
      const api = (() => {
        try {
          return loadConfig({ ...baseEnv, AI_KEY_SECRET: value }).aiKeySecret !== undefined
        } catch {
          return false
        }
      })()
      // Assert
      expect(mine, value).toBe(expected)
      expect(api, value).toBe(expected)
    }
  })
})

describe('planDevSecret', () => {
  const none = { shellValue: undefined, envFiles: [], secretFile: null }

  it('TC-U-3001: the shell value wins', () => {
    expect(planDevSecret({ ...none, shellValue: VALID }).kind).toBe('use-shell')
  })

  it('TC-U-3002: a value in apps/api/.env or the root .env wins', () => {
    const text = `AI_KEY_SECRET=${VALID}`
    expect(planDevSecret({ ...none, envFiles: [{ name: 'apps/api/.env', text }] })).toMatchObject({
      kind: 'use-env-file',
      file: 'apps/api/.env',
    })
    expect(planDevSecret({ ...none, envFiles: [{ name: '.env', text }] })).toMatchObject({ kind: 'use-env-file', file: '.env' })
  })

  it('TC-U-3003: empty or commented values count as unset', () => {
    const text = `AI_KEY_SECRET=\n# AI_KEY_SECRET=${VALID}`
    expect(planDevSecret({ shellValue: '', envFiles: [{ name: 'apps/api/.env', text }], secretFile: null }).kind).toBe('create')
  })

  it('TC-U-3004: an existing valid file is kept', () => {
    const secretFile = secretFileText(Buffer.alloc(32, 9))
    expect(planDevSecret({ ...none, secretFile }).kind).toBe('keep')
  })

  it('TC-U-3005: an existing invalid file is reported, never replaced', () => {
    for (const secretFile of ['', 'AI_KEY_SECRET=abc', `AI_KEY_SECRET=${b64(16)}`]) {
      const plan = planDevSecret({ ...none, secretFile })
      expect(plan.kind).toBe('invalid')
      expect(plan.message).toContain(SECRET_FILE)
      expect(plan.message).toContain('unreadable')
    }
  })

  it('TC-U-3006: no message holds a secret or a slice of it', () => {
    // Arrange
    const S = b64(32, 0xab)
    const text = `AI_KEY_SECRET=${S}`
    const plans = [
      planDevSecret({ ...none, shellValue: S }),
      planDevSecret({ ...none, envFiles: [{ name: 'apps/api/.env', text }] }),
      planDevSecret({ ...none, secretFile: text }),
      planDevSecret({ ...none, secretFile: `AI_KEY_SECRET=${S.slice(0, 20)}` }),
    ]
    // Assert
    for (const { message } of plans) {
      for (let i = 0; i + 8 <= S.length; i++) expect(message).not.toContain(S.slice(i, i + 8))
    }
  })
})

describe('secretFileText', () => {
  it('TC-U-3007: round-trips and starts with comment lines', () => {
    // Act
    const text = secretFileText(Buffer.alloc(32, 7))
    // Assert
    expect(readSecret(text)).toBe(b64(32, 7))
    expect(isValidSecret(readSecret(text) ?? '')).toBe(true)
    expect(text.split('\n').slice(0, 2).every((l) => l.startsWith('#'))).toBe(true)
  })
})
