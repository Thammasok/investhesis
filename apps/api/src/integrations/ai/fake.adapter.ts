import type { AiCheckStatus } from '@investhesis/domain'
import type { AiProviderPort } from './ai-provider.port.ts'

const BY_WORD: Record<string, AiCheckStatus> = {
  ok: 'connected',
  nomodel: 'model_not_found',
  fail: 'key_refused',
  limit: 'rate_limited',
  down: 'unavailable',
}

/**
 * The status comes from the key's last word (after the last `-`), compared in lower case: `...-ok`,
 * `-nomodel`, `-fail`, `-limit`, `-down`. Any other word is `connected`. Never calls fetch or logs.
 */
export const fakeAdapter = (): AiProviderPort => ({
  checkKey: async ({ apiKey }) => BY_WORD[apiKey.slice(apiKey.lastIndexOf('-') + 1).toLowerCase()] ?? 'connected',
})
