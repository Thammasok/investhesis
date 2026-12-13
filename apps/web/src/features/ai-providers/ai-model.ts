import { AI_MODELS, AI_PROVIDERS, AI_PROVIDER_IDS, AI_CHECK_STATUSES, type AiCheckStatus, type AiProvider } from '@investhesis/domain'

/** One saved connection as `GET /ai/connections` returns it. It never carries the key. */
export type AiConnectionView = {
  provider: AiProvider
  model: string
  keyHint: string
  active: boolean
  check: { status: AiCheckStatus; checkedAt: string } | null
  createdAt: string
  updatedAt: string
}

export type AiConnectionsData = { available: boolean; connections: AiConnectionView[] }

/** `Claude (Anthropic)` is written `Claude · Anthropic` on the page. Product names are data, not catalogue text. */
export const providerName = (provider: AiProvider): string => {
  const entry = AI_PROVIDERS.find((p) => p.id === provider)
  return (entry?.name ?? provider).replace(/ \((.+)\)$/, ' · $1')
}

export const providerKeyUrl = (provider: AiProvider): string => AI_PROVIDERS.find((p) => p.id === provider)?.keyUrl ?? ''

export const defaultModel = (provider: AiProvider): string => {
  const models = AI_MODELS[provider]
  return (models.find((m) => m.default) ?? models[0])!.id
}

/** A curated model shows its display name; anything else is a custom id and shows as typed. */
export function modelLabel(provider: AiProvider, model: string): { name: string; custom: boolean } {
  const known = AI_MODELS[provider].find((m) => m.id === model)
  return known ? { name: known.name, custom: false } : { name: model, custom: true }
}

const isProvider = (value: unknown): value is AiProvider => AI_PROVIDER_IDS.includes(value as AiProvider)

/**
 * The connections in card order, tolerant of a stale or odd answer: an unknown provider is dropped, a
 * second row of one provider is ignored, and a check without a readable status or time counts as not checked.
 */
export function readConnections(raw: readonly unknown[]): Map<AiProvider, AiConnectionView> {
  const out = new Map<AiProvider, AiConnectionView>()
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue
    const row = item as Record<string, unknown>
    if (!isProvider(row.provider) || out.has(row.provider)) continue
    const check = row.check as { status?: unknown; checkedAt?: unknown } | null | undefined
    const valid =
      check && AI_CHECK_STATUSES.includes(check.status as AiCheckStatus) && typeof check.checkedAt === 'string'
        ? { status: check.status as AiCheckStatus, checkedAt: check.checkedAt }
        : null
    out.set(row.provider, {
      provider: row.provider,
      model: String(row.model ?? ''),
      keyHint: String(row.keyHint ?? ''),
      active: row.active === true,
      check: valid,
      createdAt: String(row.createdAt ?? ''),
      updatedAt: String(row.updatedAt ?? ''),
    })
  }
  return out
}

/** Tone classes of a status icon (the text stays `foreground`, ux-design.md). */
export const STATUS_TONE: Record<AiCheckStatus, string> = {
  connected: 'text-primary',
  model_not_found: 'text-muted-foreground',
  key_refused: 'text-destructive',
  rate_limited: 'text-muted-foreground',
  unavailable: 'text-muted-foreground',
}
