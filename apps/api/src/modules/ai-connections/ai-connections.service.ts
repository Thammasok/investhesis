import { AI_PROVIDER_IDS, keyHint, type AiCheckStatus, type AiConnectionPut, type AiProvider } from '@investhesis/domain'
import type { Config } from '../../config/env.ts'
import type { Db, DbOrTx } from '../../db/client.ts'
import type { AiProviderPort } from '../../integrations/ai/index.ts'
import { AppError } from '../../lib/app-error.ts'
import { aiKeyAad, open, seal, SecretBoxError } from '../../lib/secret-box.ts'
import type { CheckLimiter } from './check-limiter.ts'
import { defaultRepo, type AiConnectionsRepo, type ConnectionRow } from './ai-connections.repository.ts'

export type AiConnectionView = {
  provider: AiProvider
  model: string
  keyHint: string
  active: boolean
  check: { status: AiCheckStatus; checkedAt: string } | null
  createdAt: string
  updatedAt: string
}

export type AiDeps = {
  db: Db
  secret: Buffer | undefined
  providers: Record<AiProvider, AiProviderPort>
  limiter: CheckLimiter
  now: () => Date
  repo: AiConnectionsRepo
  /** Provider failures are logged by name only; never the key, the provider body or the error text. */
  warn: (provider: AiProvider, msg: string) => void
}

const view = (r: ConnectionRow): AiConnectionView => ({
  provider: r.provider,
  model: r.model,
  keyHint: r.keyHint,
  active: r.isActive,
  check: r.checkStatus && r.checkedAt ? { status: r.checkStatus, checkedAt: r.checkedAt.toISOString() } : null,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
})

const inCardOrder = (rows: ConnectionRow[]): AiConnectionView[] =>
  [...rows].sort((a, b) => AI_PROVIDER_IDS.indexOf(a.provider) - AI_PROVIDER_IDS.indexOf(b.provider)).map(view)

const unavailable = () => new AppError({ status: 503, code: 'ai_unavailable', detail: 'AI setup is not available on this server.' })
const unreadable = () =>
  new AppError({ status: 500, code: 'ai_key_unreadable', detail: 'The saved key cannot be read. Enter the key again.' })
const notSaved = () => new AppError({ status: 404, code: 'not_found', detail: 'No saved connection for this provider.' })

function requireSecret(secret: Buffer | undefined): Buffer {
  if (!secret) throw unavailable()
  return secret
}

function openKey(secret: Buffer, userId: string, row: ConnectionRow): string {
  try {
    return open(secret, { ciphertext: row.keyCiphertext, nonce: row.keyNonce }, aiKeyAad(userId, row.provider))
  } catch (e) {
    if (e instanceof SecretBoxError) throw unreadable()
    throw e
  }
}

function takeCheck(deps: AiDeps, userId: string): void {
  const taken = deps.limiter.take(userId)
  if (!taken.ok) {
    throw new AppError({
      status: 429,
      code: 'too_many_checks',
      detail: 'Too many connection checks. Try again shortly.',
      headers: { 'retry-after': String(taken.retryAfterSeconds) },
    })
  }
}

/** The check is outside any transaction (it waits on the network). A throwing adapter counts as unavailable. */
async function runCheck(deps: AiDeps, provider: AiProvider, apiKey: string, model: string): Promise<AiCheckStatus> {
  try {
    return await deps.providers[provider].checkKey({ apiKey, model })
  } catch {
    deps.warn(provider, 'ai check failed')
    return 'unavailable'
  }
}

async function finishCheck(deps: AiDeps, userId: string, provider: AiProvider, apiKey: string, model: string): Promise<AiConnectionView> {
  const status = await runCheck(deps, provider, apiKey, model)
  const saved = await deps.repo.saveCheck(deps.db, userId, provider, status, deps.now())
  if (!saved) throw notSaved()
  return view(saved)
}

export async function list(deps: AiDeps, userId: string): Promise<{ available: boolean; connections: AiConnectionView[] }> {
  if (!deps.secret) return { available: false, connections: [] }
  return { available: true, connections: inCardOrder(await deps.repo.listForUser(deps.db, userId)) }
}

export async function save(deps: AiDeps, userId: string, provider: AiProvider, body: AiConnectionPut): Promise<AiConnectionView> {
  const secret = requireSecret(deps.secret)
  const keyRequired = () =>
    new AppError({
      status: 400,
      code: 'api_key_required',
      detail: 'An API key is required when this provider is not saved yet.',
      errors: [{ path: 'apiKey', message: 'is required for a provider that is not saved yet' }],
    })
  let apiKey = body.apiKey
  if (apiKey === undefined) {
    const saved = await deps.repo.find(deps.db, userId, provider)
    if (!saved) throw keyRequired()
    apiKey = openKey(secret, userId, saved)
  }
  takeCheck(deps, userId)
  const sealed = body.apiKey === undefined ? undefined : seal(secret, apiKey, aiKeyAad(userId, provider))
  const row = await deps.db.transaction(async (tx) => {
    await deps.repo.lockConnections(tx, userId)
    return deps.repo.upsert(
      tx,
      userId,
      provider,
      body.model,
      sealed && { ciphertext: sealed.ciphertext, nonce: sealed.nonce, version: sealed.version, hint: keyHint(apiKey) },
    )
  })
  if (!row) throw keyRequired()
  return finishCheck(deps, userId, provider, apiKey, body.model)
}

export async function check(deps: AiDeps, userId: string, provider: AiProvider): Promise<AiConnectionView> {
  const secret = requireSecret(deps.secret)
  const row = await deps.repo.find(deps.db, userId, provider)
  if (!row) throw notSaved()
  const apiKey = openKey(secret, userId, row)
  takeCheck(deps, userId)
  return finishCheck(deps, userId, provider, apiKey, row.model)
}

export async function activate(deps: AiDeps, userId: string, provider: AiProvider): Promise<{ connections: AiConnectionView[] }> {
  requireSecret(deps.secret)
  const rows = await deps.db.transaction(async (tx) => {
    await deps.repo.lockConnections(tx, userId)
    if (!(await deps.repo.setActive(tx, userId, provider))) throw notSaved()
    return deps.repo.listForUser(tx, userId)
  })
  return { connections: inCardOrder(rows) }
}

/** Needs no secret: nothing is decrypted, so an investor can always remove a saved key. */
export async function remove(deps: AiDeps, userId: string, provider: AiProvider): Promise<void> {
  await deps.db.transaction(async (tx) => {
    await deps.repo.lockConnections(tx, userId)
    await deps.repo.remove(tx, userId, provider)
  })
}

export type ActiveConnection = { provider: AiProvider; model: string; apiKey: string }

/** For later AI slices: the active connection with its key decrypted in memory, or `null` when none is active. */
export async function getActiveConnection(
  deps: { db: DbOrTx; config: Pick<Config, 'aiKeySecret'>; repo?: Pick<AiConnectionsRepo, 'findActive'> },
  userId: string,
): Promise<ActiveConnection | null> {
  const secret = requireSecret(deps.config.aiKeySecret)
  const row = await (deps.repo ?? defaultRepo).findActive(deps.db, userId)
  if (!row) return null
  return { provider: row.provider, model: row.model, apiKey: openKey(secret, userId, row) }
}
