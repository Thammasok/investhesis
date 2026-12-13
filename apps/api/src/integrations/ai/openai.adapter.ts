import type { AiLog, AiProviderPort } from './ai-provider.port.ts'
import { modelsEndpointAdapter } from './check-models-endpoint.ts'

export const openaiAdapter = (fetchImpl: typeof fetch, log: AiLog): AiProviderPort =>
  modelsEndpointAdapter({ provider: 'openai', base: 'https://api.openai.com/v1', headers: (key) => ({ authorization: `Bearer ${key}` }) }, fetchImpl, log)
