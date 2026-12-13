import { loadConfig } from '../src/config/env.ts'
import type { AppDeps } from '../src/app.ts'
import { aiProvidersFor, type AiProviderPort } from '../src/integrations/ai/index.ts'
import { baseEnv } from './env.ts'
import { buildTestApp, newUserId, testDatabaseUrl, type TestApp } from './db.ts'
import type { AiCheckStatus, AiProvider } from '@investhesis/domain'

export const SECRET_A = Buffer.alloc(32, 7)
export const SECRET_B = Buffer.alloc(32, 9)
export const SENTINEL = 'KEY-SENTINEL-abcdefghij-ok'

export const fakeProviders = () => aiProvidersFor({ aiProviders: 'fake' })

/** Providers that record each call and answer from the key's last word (the fake adapter's rule). */
export function recordingProviders() {
  const calls: { provider: AiProvider; apiKey: string; model: string }[] = []
  const fake = fakeProviders()
  const wrap = (provider: AiProvider): AiProviderPort => ({
    checkKey: async (input) => {
      calls.push({ provider, apiKey: input.apiKey, model: input.model })
      return fake[provider].checkKey(input)
    },
  })
  return { calls, providers: { anthropic: wrap('anthropic'), openai: wrap('openai'), gemini: wrap('gemini') } }
}

export const statusProvider = (status: AiCheckStatus | 'throw'): Record<AiProvider, AiProviderPort> => {
  const port: AiProviderPort = {
    checkKey: async () => {
      if (status === 'throw') throw new Error('boom KEY-SENTINEL provider text')
      return status
    },
  }
  return { anthropic: port, openai: port, gemini: port }
}

export async function aiTestApp(
  userId: string = newUserId(),
  opts: { secret?: Buffer | null; extra?: Partial<AppDeps> } = {},
): Promise<TestApp> {
  const secret = opts.secret === undefined ? SECRET_A : opts.secret
  const config = loadConfig({
    ...baseEnv,
    DATABASE_URL: testDatabaseUrl,
    MOCK_USER_ID: userId,
    ...(secret && { AI_KEY_SECRET: secret.toString('base64') }),
    AI_PROVIDERS: 'fake',
  })
  return buildTestApp(userId, { config, aiProviders: fakeProviders(), ...opts.extra })
}

export const KEY = (word: string, n = 10) => `sk-test-${'0'.repeat(n)}-${word}`
