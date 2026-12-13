import type { AnyT } from '@/i18n/loose-t'
import { loose } from '@/i18n/loose-t'
import type { AiCheckStatus } from '@investhesis/domain'
import type { AiProblem } from './ai-data'

/** The words of a problem the action returned, in the language on screen. `invalid` has no single sentence (its fields show it). */
export function problemMessage(problem: AiProblem, t: AnyT): string {
  const call = loose(t)
  switch (problem.kind) {
    case 'rate_limited':
      return problem.retryAfter ? call('ai:problem.rateLimited', { count: problem.retryAfter }) : call('ai:problem.rateLimitedSoon')
    case 'unavailable':
      return call('ai:problem.unavailable')
    case 'unreadable':
      return call('ai:problem.unreadable')
    case 'gone':
      return call('ai:problem.gone')
    default:
      return call('ai:problem.failed')
  }
}

/** `Claude · Anthropic: Connected`, the sentence of a toast and of the live region. */
export function resultLine(t: AnyT, provider: string, status: AiCheckStatus): string {
  const call = loose(t)
  return call('ai:result.line', { provider, status: call(`ai:status.${status}`) })
}
