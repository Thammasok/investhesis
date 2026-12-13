import { render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { AI_MODELS, AI_PROVIDERS, MESSAGES } from '@investhesis/domain'
import { i18n } from '@/i18n/i18n'
import { ruleOf, validationText } from '@/i18n/messages'
import { ApiError } from '@/lib/api-client'
import { StubApi } from '@/test/stub-api'
import { createAiAction, type AiActionResult } from './ai-data'
import { modelLabel, providerName, readConnections, STATUS_TONE } from './ai-model'
import { conn } from './cases-helpers'
import { CheckStatus } from './components/check-status'

const AI_RULES = ['aiKeyLength', 'aiKeyWhitespace', 'aiModelFormat', 'aiProviderUnknown'] as const

describe('ai providers: pure web parts (TC-U-2924, 2940..2942)', () => {
  it('TC-U-2924 every AI domain message is one rule and is worded in English and Thai', async () => {
    const t = i18n.t.bind(i18n)
    for (const rule of AI_RULES) {
      const text = MESSAGES[rule]
      expect(ruleOf(text)).toEqual({ rule, params: {} })
      expect(validationText(text, t as never)).not.toBe(validationText('unknown text', t as never))
    }
    await i18n.changeLanguage('th')
    try {
      for (const rule of AI_RULES) {
        const thai = validationText(MESSAGES[rule], i18n.t.bind(i18n) as never)
        expect(thai, rule).toMatch(/[฀-๿]/)
        // Provider ids are the only Latin words allowed in the Thai text.
        expect(thai.replace(/anthropic|openai|gemini/g, '').match(/[A-Za-z]{3,}/g) ?? [], rule).toEqual([])
      }
    } finally {
      await i18n.changeLanguage('en')
    }
  })

  it('TC-U-2940 cards: provider order, unknown rows dropped, custom ids flagged, curated ids named', () => {
    expect([...readConnections([]).keys()]).toEqual([])
    const rows = readConnections([
      conn('gemini'),
      { ...conn('openai'), provider: 'mistral' },
      conn('anthropic', { active: true }),
      conn('anthropic', { keyHint: 'dupe' }),
    ])
    expect([...rows.keys()].sort()).toEqual(['anthropic', 'gemini'])
    expect(rows.get('anthropic')?.keyHint).toBe('0000')
    expect(AI_PROVIDERS.map((p) => providerName(p.id))).toEqual(['Claude · Anthropic', 'OpenAI', 'Gemini · Google'])
    const curated = AI_MODELS.openai[0]!
    expect(modelLabel('openai', curated.id)).toEqual({ name: curated.name, custom: false })
    expect(modelLabel('openai', 'my-gpt:v1')).toEqual({ name: 'my-gpt:v1', custom: true })
    expect(STATUS_TONE.connected).toBe('text-primary')
    expect(STATUS_TONE.key_refused).toBe('text-destructive')
  })

  describe('TC-U-2941 result wording and time', () => {
    const original = process.env['TZ']
    afterEach(async () => {
      if (original === undefined) delete process.env['TZ']
      else process.env['TZ'] = original
      await i18n.changeLanguage('en')
    })
    it('TC-U-2941 each status has its text and tone class, null is "Not checked yet"', () => {
      const words = { connected: 'Connected', model_not_found: 'Model not found', key_refused: 'Key refused', rate_limited: 'Rate limited', unavailable: 'Provider unavailable' } as const
      for (const [s, word] of Object.entries(words)) {
        const { container, unmount } = render(<CheckStatus check={{ status: s as keyof typeof words, checkedAt: '2026-12-12T07:05:00Z' }} />)
        expect(container.textContent).toContain(word)
        expect(container.querySelector('svg')?.getAttribute('class')).toContain(STATUS_TONE[s as keyof typeof words])
        expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
        unmount()
      }
      const none = render(<CheckStatus check={null} />)
      expect(none.container.textContent).toBe('Not checked yet')
    })

    it('TC-U-2941 the time follows the browser zone: Bangkok 14:05, UTC 07:05, Thai month and CE year in Thai', async () => {
      process.env['TZ'] = 'Asia/Bangkok'
      const bangkok = render(<CheckStatus check={{ status: 'connected', checkedAt: '2026-12-12T07:05:00Z' }} />)
      expect(bangkok.container.querySelector('time')?.textContent).toBe('checked 12 Dec 2026, 14:05')
      bangkok.unmount()
      process.env['TZ'] = 'UTC'
      const utc = render(<CheckStatus check={{ status: 'connected', checkedAt: '2026-12-12T07:05:00Z' }} />)
      expect(utc.container.querySelector('time')?.textContent).toBe('checked 12 Dec 2026, 07:05')
      utc.unmount()
      await i18n.changeLanguage('th')
      const thai = render(<CheckStatus check={{ status: 'connected', checkedAt: '2026-12-12T07:05:00Z' }} />)
      expect(thai.container.querySelector('time')?.textContent).toMatch(/12 ธ\.ค\. 2026/)
    })

    // F-AI-2: an unreadable `checkedAt` is written back as the raw text instead of being left out.
    it.fails('TC-U-2941 [F-AI-2] an invalid ISO string shows no time text and does not throw', () => {
      const { container } = render(<CheckStatus check={{ status: 'connected', checkedAt: 'not a date' }} />)
      expect(container.querySelector('time')?.textContent ?? '').not.toContain('not a date')
    })
  })

  describe('TC-U-2942 action result mapping', () => {
    const run = async (routes: Record<string, unknown>, body: unknown): Promise<AiActionResult> => {
      const stub = new StubApi(routes)
      const request = new Request('http://localhost/settings/ai', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
      return (await createAiAction(stub.client())({ request, params: {}, context: undefined } as never)) as AiActionResult
    }
    const failWith = (error: ApiError) => ({ 'PUT /ai/connections/openai': () => { throw error } })
    const save = (error: ApiError) => run(failWith(error), { intent: 'save', provider: 'openai', body: { apiKey: 'k'.repeat(20), model: 'm' } })
    const problemOf = (r: AiActionResult) => (r.ok ? null : r.problem)

    it('TC-U-2942 field problems keep their path; 404, 503, unreadable, network and 5xx map to neutral kinds; a 401 is a session', async () => {
      const invalid = await save(new ApiError(400, { code: 'validation_failed', errors: [{ path: 'apiKey', message: 'x' }, { path: 'model', message: 'y' }] }))
      expect(problemOf(invalid)).toEqual({ kind: 'invalid', errors: [{ path: 'apiKey', message: 'x' }, { path: 'model', message: 'y' }] })
      expect(problemOf(await save(new ApiError(404, { code: 'not_found' })))).toEqual({ kind: 'gone' })
      expect(problemOf(await save(new ApiError(503, { code: 'ai_unavailable' })))).toEqual({ kind: 'unavailable' })
      expect(problemOf(await save(new ApiError(500, { code: 'ai_key_unreadable' })))).toEqual({ kind: 'unreadable' })
      expect(problemOf(await save(new ApiError(500, { code: 'internal', detail: 'SECRET DETAIL' })))).toEqual({ kind: 'failed' })
      expect(problemOf(await save(new ApiError(0, {}, 'network_error')))).toEqual({ kind: 'failed' })
      expect(problemOf(await save(new ApiError(401, { code: 'unauthenticated' })))).toEqual({ kind: 'session' })
      expect(JSON.stringify(await save(new ApiError(500, { code: 'internal', detail: 'SECRET DETAIL' })))).not.toContain('SECRET DETAIL')
    })

    it('TC-U-2942 a 429 carries the whole seconds of Retry-After, and none when the header is missing or not a number', async () => {
      expect(problemOf(await save(new ApiError(429, { code: 'too_many_checks' }, undefined, 20)))).toEqual({ kind: 'rate_limited', retryAfter: 20 })
      // The client reads the header with `Number(value) || undefined`: a missing, non-numeric or zero value is undefined.
      for (const missing of [undefined, Number('abc') || undefined, Number('0') || undefined]) {
        expect(problemOf(await save(new ApiError(429, { code: 'too_many_checks' }, undefined, missing)))).toEqual({ kind: 'rate_limited', retryAfter: undefined })
      }
    })

    // F-AI-3: the action passes `Retry-After` through; a value outside 1..60 is shown as it is.
    it.fails('TC-U-2942 [F-AI-3] a Retry-After outside 1..60 is clamped to 1..60', async () => {
      const high = problemOf(await save(new ApiError(429, { code: 'too_many_checks' }, undefined, 61)))
      expect(high).toEqual({ kind: 'rate_limited', retryAfter: 60 })
    })

    it('TC-U-2942 each intent calls its route; an unknown intent or provider is a failed result without a request (pinned: it does not throw)', async () => {
      const stub = new StubApi({
        'POST /ai/connections/gemini/check': { provider: 'gemini' },
        'PUT /ai/active': { connections: [] },
        'DELETE /ai/connections/gemini': undefined,
      })
      const act = async (body: unknown) => {
        const request = new Request('http://localhost/', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
        return (await createAiAction(stub.client())({ request, params: {}, context: undefined } as never)) as AiActionResult
      }
      expect((await act({ intent: 'check', provider: 'gemini' })).ok).toBe(true)
      expect((await act({ intent: 'activate', provider: 'gemini' })).ok).toBe(true)
      expect((await act({ intent: 'remove', provider: 'gemini' })).ok).toBe(true)
      expect(stub.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /ai/connections/gemini/check', 'PUT /ai/active', 'DELETE /ai/connections/gemini'])
      const before = stub.calls.length
      expect(problemOf(await act({ intent: 'explode', provider: 'gemini' }))).toEqual({ kind: 'failed' })
      expect(problemOf(await act({ intent: 'save', provider: 'azure' }))).toEqual({ kind: 'failed' })
      expect(stub.calls).toHaveLength(before)
    })
  })
})
