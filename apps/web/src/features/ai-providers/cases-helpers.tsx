import { screen } from '@testing-library/react'
import { AI_MODELS, type AiCheckStatus, type AiProvider } from '@investhesis/domain'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { StubApi } from '@/test/stub-api'
import type { AiConnectionView } from './ai-model'

export const KEY = 'KEY-SENTINEL-abcdefghij-ok'

export const conn = (provider: AiProvider, over: Partial<AiConnectionView> = {}): AiConnectionView => ({
  provider,
  model: AI_MODELS[provider].find((m) => m.default)!.id,
  keyHint: '0000',
  active: false,
  check: { status: 'connected', checkedAt: '2026-12-12T07:05:00.000Z' },
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-12T07:05:00.000Z',
  ...over,
})

/** Dataset AI-A: anthropic active and connected, openai refused with a custom id, gemini not saved. */
export const aiA = (): AiConnectionView[] => [
  conn('anthropic', { active: true, keyHint: '1a2b' }),
  conn('openai', { keyHint: '9xYz', model: 'my-gpt:v1', check: { status: 'key_refused', checkedAt: '2026-12-11T02:12:00.000Z' } }),
]

type Script = {
  /** Status a save or check answers with. */
  status?: AiCheckStatus
  /** Throws instead of answering. */
  /** Held until the test settles it: the request is answered after it. */
  gate?: { save?: Promise<unknown>; check?: Promise<unknown> }
  fail?: Partial<Record<'save' | 'check' | 'activate' | 'remove', () => unknown>>
}

/** A stub that answers the five routes like the API: PUT saves (first connection becomes active), PUT /ai/active moves it. */
export function aiServer(initial: AiConnectionView[] = aiA(), available = true, script: Script = {}) {
  let rows = initial.map((c) => ({ ...c }))
  const out = (c: AiConnectionView) => ({ ...c, check: c.check })
  const stub = new StubApi({
    'GET /ai/connections': () => ({ available, connections: rows.map(out) }),
    'PUT /ai/connections/:provider': async (req: { params?: Record<string, string>; body?: unknown }) => {
      await script.gate?.save
      await script.fail?.save?.()
      const provider = req.params!['provider'] as AiProvider
      const body = req.body as { apiKey?: string; model: string }
      const existing = rows.find((r) => r.provider === provider)
      const next = conn(provider, {
        model: body.model,
        keyHint: body.apiKey ? body.apiKey.slice(-4) : (existing?.keyHint ?? '0000'),
        active: existing?.active ?? rows.every((r) => !r.active),
        check: { status: script.status ?? 'connected', checkedAt: '2026-12-13T08:00:00.000Z' },
      })
      rows = [...rows.filter((r) => r.provider !== provider), next]
      return next
    },
    'POST /ai/connections/:provider/check': async (req: { params?: Record<string, string> }) => {
      await script.gate?.check
      await script.fail?.check?.()
      const provider = req.params!['provider'] as AiProvider
      const existing = rows.find((r) => r.provider === provider)
      if (!existing) throw new ApiError(404, { code: 'not_found' })
      existing.check = { status: script.status ?? 'connected', checkedAt: '2026-12-13T08:00:00.000Z' }
      return existing
    },
    'PUT /ai/active': async (req: { body?: unknown }) => {
      await script.fail?.activate?.()
      const { provider } = req.body as { provider: AiProvider }
      rows = rows.map((r) => ({ ...r, active: r.provider === provider }))
      return { connections: rows }
    },
    'DELETE /ai/connections/:provider': async (req: { params?: Record<string, string> }) => {
      await script.fail?.remove?.()
      rows = rows.filter((r) => r.provider !== req.params!['provider'])
      return undefined
    },
  })
  return stub
}

export const open = async (stub: StubApi, path = '/settings/ai') => {
  const view = renderApp(path, stub)
  await screen.findByRole('heading', { level: 1, name: /AI providers|ผู้ให้บริการ AI/ }, { timeout: 8000 })
  return { ...view, stub }
}

export const apiCalls = (stub: StubApi) => stub.calls.filter((c) => c.path.startsWith('/ai/'))
