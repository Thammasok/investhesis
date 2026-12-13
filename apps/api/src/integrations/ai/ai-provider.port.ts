import type { AiCheckStatus, AiProvider } from '@investhesis/domain'

export type AiCheckInput = { apiKey: string; model: string; signal?: AbortSignal }

export interface AiProviderPort {
  checkKey(input: AiCheckInput): Promise<AiCheckStatus>
}

/** The slice of a pino logger the adapters use; they log provider, status class and duration only. */
export type AiLog = { info(obj: { provider: AiProvider; statusClass: string; durationMs: number }, msg: string): void }
