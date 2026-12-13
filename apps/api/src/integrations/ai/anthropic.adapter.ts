import type { AiLog, AiProviderPort } from './ai-provider.port.ts'
import { modelsEndpointAdapter } from './check-models-endpoint.ts'

/** Checked against the Anthropic SDK's own default header on 2026-12-13 (Context7). */
export const ANTHROPIC_VERSION = '2026-10-21'

export const anthropicAdapter = (fetchImpl: typeof fetch, log: AiLog): AiProviderPort =>
  modelsEndpointAdapter(
    { provider: 'anthropic', base: 'https://api.anthropic.com/v1', headers: (key) => ({ 'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION }) },
    fetchImpl,
    log,
  )
