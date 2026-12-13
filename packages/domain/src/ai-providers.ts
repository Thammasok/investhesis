import { z } from 'zod'
import { MESSAGES } from './messages.ts'
import { rejectUnknownKeys } from './reject-unknown.ts'

export type AiProvider = 'anthropic' | 'openai' | 'gemini'

export const AI_PROVIDER_IDS = ['anthropic', 'openai', 'gemini'] as const satisfies readonly AiProvider[]

/** Card order; `keyUrl` is the provider's page for creating an API key. */
export const AI_PROVIDERS = [
  { id: 'anthropic', name: 'Claude (Anthropic)', keyUrl: 'https://platform.claude.com/settings/keys' },
  { id: 'openai', name: 'OpenAI', keyUrl: 'https://platform.openai.com/api-keys' },
  { id: 'gemini', name: 'Gemini (Google)', keyUrl: 'https://aistudio.google.com/apikey' },
] as const

export type AiModel = { id: string; name: string; default?: true }

/** Curated models per provider (ai-providers v1.0, taken from each provider's docs on 2026-12-13). */
export const AI_MODELS: Record<AiProvider, readonly AiModel[]> = {
  anthropic: [
    { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', default: true },
    { id: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
    { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5' },
  ],
  openai: [
    { id: 'gpt-6.2-astra', name: 'GPT-6.2 Astra', default: true },
    { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol' },
    { id: 'gpt-5.4-mini', name: 'GPT-5.4 mini' },
  ],
  gemini: [
    { id: 'gemini-4-argon', name: 'Gemini 4 Argon' },
    { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', default: true },
    { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite' },
  ],
}

export const MODEL_ID_PATTERN = /^[A-Za-z0-9._:/-]{1,100}$/

export const AI_CHECK_STATUSES = ['connected', 'model_not_found', 'key_refused', 'rate_limited', 'unavailable'] as const
export type AiCheckStatus = (typeof AI_CHECK_STATUSES)[number]

const API_KEY_MIN = 20
const API_KEY_MAX = 300

const apiKey = z
  .string()
  .trim()
  .superRefine((v, ctx) => {
    if (/\s/u.test(v)) ctx.addIssue({ code: 'custom', message: MESSAGES.aiKeyWhitespace })
    else if (v.length < API_KEY_MIN || v.length > API_KEY_MAX) ctx.addIssue({ code: 'custom', message: MESSAGES.aiKeyLength })
  })

const model = z
  .string()
  .transform((v) => (v.startsWith('models/') ? v.slice('models/'.length) : v))
  .refine((v) => MODEL_ID_PATTERN.test(v) && !/^\.+$/.test(v), { message: MESSAGES.aiModelFormat })

const connectionShape = { apiKey: apiKey.optional(), model }

/** `PUT /ai/connections/{provider}`: the key may be left out to keep the saved one. */
export const AiConnectionPut = z.looseObject(connectionShape).superRefine((v, ctx) => {
  rejectUnknownKeys(v, Object.keys(connectionShape), ctx)
})
export type AiConnectionPut = z.output<typeof AiConnectionPut>

const activeShape = { provider: z.enum(AI_PROVIDER_IDS, { error: MESSAGES.aiProviderUnknown }) }

export const AiActivePut = z.looseObject(activeShape).superRefine((v, ctx) => {
  rejectUnknownKeys(v, Object.keys(activeShape), ctx)
})
export type AiActivePut = z.output<typeof AiActivePut>

/** The last four characters of a key (the whole key when shorter). */
export function keyHint(key: string): string {
  return key.slice(-4)
}

/** One saved connection as the API returns it; never carries the key. */
export type AiConnection = {
  provider: AiProvider
  model: string
  keyHint: string
  active: boolean
  checkStatus: AiCheckStatus | null
  checkedAt: string | null
}
