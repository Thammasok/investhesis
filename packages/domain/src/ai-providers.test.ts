import { describe, expect, it } from 'vitest'
import {
  AI_CHECK_STATUSES,
  AI_MODELS,
  AI_PROVIDERS,
  AiActivePut,
  AiConnectionPut,
  MODEL_ID_PATTERN,
  keyHint,
} from './ai-providers.ts'

const pathsOf = (r: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  r.error?.issues.map((i) => String(i.path[0])) ?? []

describe('ai providers', () => {
  it('TC-U-2900: curated lists are well formed', () => {
    expect(AI_PROVIDERS.map((p) => p.id)).toEqual(['anthropic', 'openai', 'gemini'])
    for (const p of AI_PROVIDERS) {
      expect(p.name.length).toBeGreaterThan(0)
      expect(p.keyUrl).toMatch(/^https:\/\//)
      const models = AI_MODELS[p.id]
      expect(models.length).toBeGreaterThanOrEqual(1)
      expect(models.filter((m) => m.default)).toHaveLength(1)
      for (const m of models) {
        expect(m.id).toMatch(MODEL_ID_PATTERN)
        expect(m.name.length).toBeGreaterThan(0)
      }
      expect(new Set(models.map((m) => m.id)).size).toBe(models.length)
    }
    expect(AI_MODELS.anthropic.find((m) => m.default)?.id).toBe('claude-sonnet-5-5')
    expect(AI_MODELS.anthropic.map((m) => m.id)).toEqual(['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'])
    expect(AI_CHECK_STATUSES).toEqual(['connected', 'model_not_found', 'key_refused', 'rate_limited', 'unavailable'])
  })

  it('TC-U-2901: API key rules', () => {
    const cases: [string, string | null][] = [
      ['  sk-ant-api03-abcdefghijklmnop  ', 'sk-ant-api03-abcdefghijklmnop'],
      ['sk-short', null],
      ['sk-ant api03 abcdefghijklmnop', null],
      ['a\tbcdefghijklmnopqrstu', null],
      ['a'.repeat(300), 'a'.repeat(300)],
      ['a'.repeat(301), null],
    ]
    const got = cases.map(([apiKey]) => {
      const r = AiConnectionPut.safeParse({ apiKey, model: 'claude-sonnet-5-5' })
      return r.success ? r.data.apiKey : pathsOf(r)
    })
    expect(got).toEqual(cases.map(([, expected]) => expected ?? ['apiKey']))
    expect(AiConnectionPut.safeParse({ apiKey: 123, model: 'm' }).success).toBe(false)
  })

  it('TC-U-2902: model id rules', () => {
    const cases: [string, string | null][] = [
      ['gpt-x.1', 'gpt-x.1'],
      ['models/gemini-x-pro', 'gemini-x-pro'],
      ['org/model:v2', 'org/model:v2'],
      ['', null],
      ['has space', null],
      ['<script>', null],
      ['a'.repeat(101), null],
      ['models/', null],
    ]
    const got = cases.map(([model]) => {
      const r = AiConnectionPut.safeParse({ model })
      return r.success ? r.data.model : pathsOf(r)
    })
    expect(got).toEqual(cases.map(([, expected]) => expected ?? ['model']))
    expect(AiConnectionPut.safeParse({}).success).toBe(false)
    expect(AiConnectionPut.safeParse({ model: 5 }).success).toBe(false)
  })

  it('TC-U-2921: model ids made only of dots are refused (R-1)', () => {
    const outcome = (model: string) => {
      const r = AiConnectionPut.safeParse({ model })
      return r.success ? 'ok' : pathsOf(r).join()
    }
    expect(['.', '..', '...', 'models/..', 'models/.'].map(outcome)).toEqual(Array(5).fill('model'))
    expect(['a.', '.a', 'a..b', 'gpt-x.1', 'org/model:v2'].map(outcome)).toEqual(Array(5).fill('ok'))
  })

  it('TC-U-2903: strict shapes', () => {
    const a = AiConnectionPut.safeParse({ model: 'm', baseUrl: 'https://evil.test' })
    expect(a.success).toBe(false)
    expect(pathsOf(a)).toEqual(['baseUrl'])
    const b = AiActivePut.safeParse({ provider: 'azure' })
    expect(b.success).toBe(false)
    expect(pathsOf(b)).toEqual(['provider'])
    expect(AiActivePut.parse({ provider: 'gemini' })).toEqual({ provider: 'gemini' })
    expect(pathsOf(AiActivePut.safeParse({ provider: 'openai', x: 1 }))).toEqual(['x'])
    expect(pathsOf(AiActivePut.safeParse({}))).toEqual(['provider'])
  })

  it('TC-U-2904: key hint', () => {
    expect(keyHint('sk-ant-api03-xyz1a2b')).toBe('1a2b')
    expect(keyHint('ab')).toBe('ab')
  })
})
