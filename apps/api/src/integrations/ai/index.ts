import { AI_PROVIDER_IDS, type AiProvider } from '@investhesis/domain'
import type { Config } from '../../config/env.ts'
import type { AiLog, AiProviderPort } from './ai-provider.port.ts'
import { anthropicAdapter } from './anthropic.adapter.ts'
import { fakeAdapter } from './fake.adapter.ts'
import { geminiAdapter } from './gemini.adapter.ts'
import { openaiAdapter } from './openai.adapter.ts'

export type { AiCheckInput, AiLog, AiProviderPort } from './ai-provider.port.ts'

const silent: AiLog = { info: () => {} }

export function aiProvidersFor(config: Pick<Config, 'aiProviders'>, fetchImpl: typeof fetch = fetch, log: AiLog = silent): Record<AiProvider, AiProviderPort> {
  if (config.aiProviders === 'fake') return Object.fromEntries(AI_PROVIDER_IDS.map((id) => [id, fakeAdapter()])) as Record<AiProvider, AiProviderPort>
  return { anthropic: anthropicAdapter(fetchImpl, log), openai: openaiAdapter(fetchImpl, log), gemini: geminiAdapter(fetchImpl, log) }
}
