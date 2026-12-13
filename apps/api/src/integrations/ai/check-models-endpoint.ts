import type { AiCheckStatus, AiProvider } from '@investhesis/domain'
import type { AiCheckInput, AiLog, AiProviderPort } from './ai-provider.port.ts'

export const CHECK_TIMEOUT_MS = 10_000

export type Endpoint = {
  provider: AiProvider
  /** Fixed base URL with no trailing slash (the only place the host is written). */
  base: string
  headers: (apiKey: string) => Record<string, string>
}

const statusClass = (status: number) => `${Math.floor(status / 100)}xx`

function mapStatus(status: number): AiCheckStatus {
  if (status === 200) return 'connected'
  if (status === 404) return 'model_not_found'
  if (status === 401 || status === 403) return 'key_refused'
  if (status === 429) return 'rate_limited'
  return 'unavailable'
}

function safeLog(log: AiLog, provider: AiProvider, cls: string, started: number) {
  try {
    log.info({ provider, statusClass: cls, durationMs: Date.now() - started }, 'ai key check')
  } catch {
    // logging must never change the check's answer
  }
}

/** GET <base>/models/<model> with the key in a header: the one check all three providers share (ADR-001). */
export function modelsEndpointAdapter(endpoint: Endpoint, fetchImpl: typeof fetch, log: AiLog): AiProviderPort {
  return {
    async checkKey({ apiKey, model, signal }: AiCheckInput): Promise<AiCheckStatus> {
      // `.` and `..` would be resolved as dot segments by the URL parser and hit another path.
      if (/^\.+$/.test(model)) return 'model_not_found'

      const started = Date.now()
      const timeout = new AbortController()
      const timer = setTimeout(() => timeout.abort(), CHECK_TIMEOUT_MS)
      const combined = signal ? AbortSignal.any([signal, timeout.signal]) : timeout.signal
      const aborted = new Promise<never>((_resolve, reject) => {
        const fail = () => reject(new Error('aborted'))
        if (combined.aborted) fail()
        else combined.addEventListener('abort', fail, { once: true })
      })
      aborted.catch(() => {})
      try {
        const res = await Promise.race([
          fetchImpl(`${endpoint.base}/models/${encodeURIComponent(model)}`, {
            method: 'GET',
            headers: { ...endpoint.headers(apiKey), accept: 'application/json', 'user-agent': 'investhesis-api' },
            redirect: 'error',
            signal: combined,
          }),
          aborted,
        ])
        void res.body?.cancel().catch(() => {})
        safeLog(log, endpoint.provider, statusClass(res.status), started)
        return mapStatus(res.status)
      } catch {
        safeLog(log, endpoint.provider, timeout.signal.aborted ? 'timeout' : 'error', started)
        return 'unavailable'
      } finally {
        clearTimeout(timer)
      }
    },
  }
}
