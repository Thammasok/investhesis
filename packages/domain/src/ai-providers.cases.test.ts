import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AI_CHECK_STATUSES, AI_MODELS, AI_PROVIDERS, AiActivePut, AiConnectionPut, keyHint } from './ai-providers.ts'
import { MESSAGES } from './messages.ts'

type Issues = { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }
const failures = (r: Issues) => r.error?.issues.map((i) => [String(i.path[0]), i.message]) ?? []
const key = (apiKey: unknown) => AiConnectionPut.safeParse({ apiKey, model: 'm' })

describe('ai providers: boundaries and purity (TC-U-2920..2925)', () => {
  it('TC-U-2920: key lengths 19/20/300/301 and white space', () => {
    expect(key('a'.repeat(19)).success).toBe(false)
    expect(key('a'.repeat(20)).success).toBe(true)
    expect(key('a'.repeat(300)).success).toBe(true)
    expect(key('a'.repeat(301)).success).toBe(false)
    const lengths = [19, 301].map((n) => failures(key('a'.repeat(n))))
    expect(lengths).toEqual([[['apiKey', MESSAGES.aiKeyLength]], [['apiKey', MESSAGES.aiKeyLength]]])
    // Trimmed at both ends (String.prototype.trim: NBSP and em space are white space), so the padded key passes.
    const padded = key(`  ${'k'.repeat(20)} \n`)
    expect(padded.success && padded.data.apiKey).toBe('k'.repeat(20))
    for (const inner of [' ', ' ', '\n', '\t', ' ']) {
      const bad = key(`${'k'.repeat(10)}${inner}${'k'.repeat(10)}`)
      expect(failures(bad)).toEqual([['apiKey', MESSAGES.aiKeyWhitespace]])
    }
    for (const blank of ['    ', '', null, 1.2345678901234567e19]) expect(failures(key(blank)).map(([p]) => p)).toEqual(['apiKey'])
  })

  it('TC-U-2920: no failure message contains the key text', () => {
    const secret = `KEY-SENTINEL ${'x'.repeat(12)}`
    const text = JSON.stringify(failures(key(secret)))
    expect(text).not.toContain('KEY-SENTINEL')
    expect(failures(key(secret))).toHaveLength(1)
  })

  it('TC-U-2922: keyHint is the last four characters and nothing earlier', () => {
    expect(keyHint('sk-ant-api03-xyz1a2b')).toBe('1a2b')
    expect(keyHint(`${'a'.repeat(16)}0-ok`)).toBe('0-ok')
    expect(keyHint('abcd')).toBe('abcd')
    expect(keyHint('')).toBe('')
    const astral = `${'a'.repeat(19)}\u{1F600}`
    // Pinned as built: slice counts UTF-16 units, so the astral character takes two of the four.
    expect(keyHint(astral)).toBe('aa\u{1F600}')
    expect(keyHint(astral)).toHaveLength(4)
    const hint = keyHint('SECRETPREFIX-abcdefgh1234')
    expect(hint).toBe('1234')
    expect(hint).not.toContain('S')
  })

  it('TC-U-2923: AiActivePut accepts one provider only', () => {
    const verdicts = [{ provider: 'openai' }, {}, { provider: null }, { provider: 'ANTHROPIC' }, { provider: 'azure' }, { provider: 'openai', extra: 1 }, 'openai'].map((v) => {
      const r = AiActivePut.safeParse(v)
      return r.success ? 'ok' : r.error.issues.map((i) => String(i.path[0] ?? '')).join(',')
    })
    expect(verdicts[0]).toBe('ok')
    expect(verdicts.slice(1, 5)).toEqual(['provider', 'provider', 'provider', 'provider'])
    expect(verdicts[5]).toBe('extra')
    expect(verdicts[6]).not.toBe('ok')
  })

  it('TC-U-2925: curated lists, hosts and statuses', () => {
    for (const p of AI_PROVIDERS) {
      const host = new URL(p.keyUrl)
      expect(host.protocol).toBe('https:')
      const word = { anthropic: 'claude.com', openai: 'openai.com', gemini: 'google.com' }[p.id]
      expect(host.hostname.endsWith(word)).toBe(true)
      expect(new Set(AI_MODELS[p.id].map((m) => m.id)).size).toBe(AI_MODELS[p.id].length)
      for (const m of AI_MODELS[p.id]) expect(m.name.trim()).not.toBe('')
    }
    expect([...AI_CHECK_STATUSES]).toEqual(['connected', 'model_not_found', 'key_refused', 'rate_limited', 'unavailable'])
  })

  it('TC-U-2925: the source is erasable and imports only zod and sibling .ts files', () => {
    const source = readFileSync(new URL('./ai-providers.ts', import.meta.url), 'utf8')
    expect(source).not.toMatch(/^\s*(export\s+)?(const\s+)?enum\s/m)
    expect(source).not.toMatch(/^\s*(export\s+)?namespace\s/m)
    expect(source).not.toMatch(/constructor\s*\(\s*(public|private|protected|readonly)\s/)
    const specs = [...source.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1] as string)
    expect(specs.length).toBeGreaterThan(0)
    for (const s of specs) expect(s === 'zod' || /^\.\/[\w-]+\.ts$/.test(s)).toBe(true)
  })
})
