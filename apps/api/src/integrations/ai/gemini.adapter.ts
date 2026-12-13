import type { AiLog, AiProviderPort } from './ai-provider.port.ts'
import { modelsEndpointAdapter } from './check-models-endpoint.ts'

export const geminiAdapter = (fetchImpl: typeof fetch, log: AiLog): AiProviderPort =>
  modelsEndpointAdapter(
    { provider: 'gemini', base: 'https://generativelanguage.googleapis.com/v1beta', headers: (key) => ({ 'x-goog-api-key': key }) },
    fetchImpl,
    log,
  )
