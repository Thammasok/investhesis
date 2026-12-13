// Manual smoke check against the real providers (ai-providers T-003): `pnpm test:ai-live`.
// Reads ANTHROPIC_API_KEY, OPENAI_API_KEY and GEMINI_API_KEY from the environment and skips a provider
// without its key. Not part of `pnpm test`, `pnpm test:supabase` or the gate.
import { describe, expect, it } from 'vitest'
import { AI_MODELS, type AiProvider } from '../packages/domain/src/index.ts'
import { aiProvidersFor } from '../apps/api/src/integrations/ai/index.ts'

const KEYS: Record<AiProvider, string | undefined> = {
  anthropic: process.env.ANTHROPIC_API_KEY,
  openai: process.env.OPENAI_API_KEY,
  gemini: process.env.GEMINI_API_KEY,
}
const ports = aiProvidersFor({ aiProviders: 'real' })

describe.each(Object.keys(KEYS) as AiProvider[])('live %s', (provider) => {
  const apiKey = KEYS[provider]
  const model = AI_MODELS[provider].find((m) => m.default)?.id ?? 'unknown'

  it.skipIf(!apiKey)('connected for a good key and a curated model', async () => {
    expect(await ports[provider].checkKey({ apiKey: apiKey ?? '', model })).toBe('connected')
  })
  it.skipIf(!apiKey)('model_not_found for a model that does not exist', async () => {
    expect(await ports[provider].checkKey({ apiKey: apiKey ?? '', model: 'no-such-model-investhesis' })).toBe('model_not_found')
  })
  it.skipIf(!apiKey)('key_refused for a bad key', async () => {
    expect(await ports[provider].checkKey({ apiKey: 'invalid-key-investhesis-0000000000', model })).toBe('key_refused')
  })
})
