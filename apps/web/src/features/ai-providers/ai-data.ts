import type { ActionFunctionArgs } from 'react-router'
import type { AiProvider } from '@investhesis/domain'
import { AI_PROVIDER_IDS } from '@investhesis/domain'
import { ApiError, type ApiClient } from '@/lib/api-client'
import type { AiConnectionView, AiConnectionsData } from './ai-model'

/** The loader never throws for a failed read: the page words it locally (a failed read is not the route error page). */
export type AiLoaderData = ({ ok: true } & AiConnectionsData) | { ok: false }

export const createAiLoader =
  (api: ApiClient) =>
  async (): Promise<AiLoaderData> => {
    try {
      const data = await api.get<AiConnectionsData>('/ai/connections')
      return { ok: true, available: data.available === true, connections: Array.isArray(data.connections) ? data.connections : [] }
    } catch (error) {
      // A 401 is the session ending (the client is already leaving for sign-in).
      if (error instanceof ApiError && error.status !== 401) return { ok: false }
      throw error
    }
  }

/** What went wrong, as data, so the text follows the language at render. */
export type AiProblem =
  | { kind: 'invalid'; errors: { path: string; message: string }[] }
  | { kind: 'rate_limited'; retryAfter: number | undefined }
  | { kind: 'unavailable' | 'unreadable' | 'gone' | 'failed' | 'session' }

export type AiActionResult =
  | { intent: 'save' | 'check'; provider: AiProvider; ok: true; connection: AiConnectionView }
  | { intent: 'activate' | 'remove'; provider: AiProvider; ok: true; connection?: undefined }
  | { intent: string; provider: AiProvider | null; ok: false; problem: AiProblem }

// Worded by the `ai` catalogue (not `problems`), so they are named here rather than matched by the problem-code scan.
const UNAVAILABLE = 'ai_unavailable'
const UNREADABLE = 'ai_key_unreadable'

const problemOf = (error: ApiError): AiProblem => {
  if (error.status === 401) return { kind: 'session' }
  if (error.status === 429) return { kind: 'rate_limited', retryAfter: error.retryAfter }
  if (error.status === 400) return { kind: 'invalid', errors: error.errors }
  if (error.code === UNAVAILABLE) return { kind: 'unavailable' }
  if (error.code === UNREADABLE) return { kind: 'unreadable' }
  if (error.status === 404) return { kind: 'gone' }
  return { kind: 'failed' }
}

const isProvider = (v: unknown): v is AiProvider => AI_PROVIDER_IDS.includes(v as AiProvider)

/**
 * Action of `/settings/ai`. Every intent is submitted as JSON (`{ intent, provider, ... }`), so a key never
 * reaches a URL or form history. Problems the investor can act on come back as data; the page re-reads after each answer.
 */
export const createAiAction =
  (api: ApiClient) =>
  async ({ request }: ActionFunctionArgs): Promise<AiActionResult> => {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const intent = typeof body?.intent === 'string' ? body.intent : ''
    const provider = body?.provider
    if (!isProvider(provider) || !['save', 'check', 'activate', 'remove'].includes(intent)) {
      return { intent, provider: null, ok: false, problem: { kind: 'failed' } }
    }
    try {
      if (intent === 'save') {
        const connection = await api.put<AiConnectionView>(`/ai/connections/${provider}`, { body: body?.body })
        return { intent, provider, ok: true, connection }
      }
      if (intent === 'check') {
        const connection = await api.post<AiConnectionView>(`/ai/connections/${provider}/check`)
        return { intent, provider, ok: true, connection }
      }
      if (intent === 'activate') {
        await api.put('/ai/active', { body: { provider } })
        return { intent, provider, ok: true }
      }
      await api.delete(`/ai/connections/${provider}`)
      return { intent: 'remove', provider, ok: true }
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      return { intent, provider, ok: false, problem: problemOf(error) }
    }
  }
