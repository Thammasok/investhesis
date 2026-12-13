import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { open, seal, SecretBoxError } from './secret-box.ts'

const secret = randomBytes(32)
const aad = 'ai-key:v1:u1:anthropic'
const key = 'sk-ant-api03-abc'

const thrown = (run: () => unknown): unknown => {
  try {
    run()
  } catch (err) {
    return err
  }
  return undefined
}

describe('secret box', () => {
  it('TC-U-2906 round trips with fresh nonces', () => {
    const a = seal(secret, key, aad)
    const b = seal(secret, key, aad)
    expect(open(secret, a, aad)).toBe(key)
    expect(open(secret, b, aad)).toBe(key)
    expect(a.nonce).toHaveLength(12)
    expect(a.nonce.equals(b.nonce)).toBe(false)
    expect(a.ciphertext.equals(b.ciphertext)).toBe(false)
    expect(a.version).toBe(1)
  })

  it('TC-U-2907 refuses wrong context, tampering and another secret', () => {
    const box = seal(secret, key, aad)
    const flipped = Buffer.from(box.ciphertext)
    flipped[0] = (flipped[0] ?? 0) ^ 1
    const attempts = [
      () => open(secret, box, 'ai-key:v1:u2:anthropic'),
      () => open(secret, box, 'ai-key:v1:u1:openai'),
      () => open(secret, { ...box, ciphertext: flipped }, aad),
      () => open(randomBytes(32), box, aad),
    ]
    for (const attempt of attempts) {
      const err = thrown(attempt)
      expect(err).toBeInstanceOf(SecretBoxError)
      expect((err as Error).message).not.toContain(key)
      expect((err as Error).cause).toBeUndefined()
    }
  })

  it('TC-U-2926 handles edge payloads', () => {
    for (const text of ['', 'k', 'x'.repeat(300), 'กขค', '😀']) {
      const box = seal(secret, text, aad)
      expect(box.ciphertext).toHaveLength(Buffer.byteLength(text) + 16)
      expect(open(secret, box, aad)).toBe(text)
    }
    const nonces = new Set(Array.from({ length: 1000 }, () => seal(secret, key, aad).nonce.toString('hex')))
    expect(nonces.size).toBe(1000)
  })

  it('TC-U-2927 turns malformed input into SecretBoxError only', () => {
    const box = seal(secret, key, aad)
    const badTag = Buffer.from(box.ciphertext)
    badTag[badTag.length - 1] = (badTag[badTag.length - 1] ?? 0) ^ 1
    const cases: (() => unknown)[] = [
      () => open(secret, { ciphertext: Buffer.alloc(0), nonce: box.nonce }, aad),
      () => open(secret, { ciphertext: Buffer.alloc(15), nonce: box.nonce }, aad),
      () => open(secret, { ciphertext: Buffer.alloc(16), nonce: box.nonce }, aad),
      () => open(secret, { ciphertext: box.ciphertext, nonce: Buffer.alloc(11) }, aad),
      () => open(secret, { ciphertext: box.ciphertext, nonce: Buffer.alloc(13) }, aad),
      () => open(secret, { ciphertext: badTag, nonce: box.nonce }, aad),
      () => seal(randomBytes(31), key, aad),
      () => seal(randomBytes(33), key, aad),
      () => open(randomBytes(31), box, aad),
      () => open(randomBytes(33), box, aad),
    ]
    const messages = new Set<string>()
    for (const run of cases) {
      const err = thrown(run)
      expect(err).toBeInstanceOf(SecretBoxError)
      expect((err as Error).cause).toBeUndefined()
      messages.add((err as Error).message)
    }
    expect(messages.size).toBe(1)
  })
})
