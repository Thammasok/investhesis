import { CHAIN_LIMITS, chainKey, MESSAGES } from '@investhesis/domain'
import type { DbOrTx } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { uuidv7 } from '../../lib/ids.ts'
import { lockChains } from './chain-lock.ts'
import * as repo from './chains.repository.ts'

/** The repository calls the chain transactions make; tests replace them to inject failures. */
export type ChainsRepo = typeof repo
export const chainsRepo: ChainsRepo = { ...repo }

export type ChainRef = { chainId: string } | { name: string }
export type MembershipRef = { chainId: string; position: repo.Position | null }

export const chainLimitError = () => new AppError({ status: 409, code: 'chain_limit', detail: MESSAGES.chainLimit })

/** Two refs that resolve to one chain (an id and a name, say) are a 400 at the later one. */
function duplicateOf(ids: readonly string[], id: string, index: number): void {
  if (ids.includes(id)) throw new AppError({ status: 400, code: 'validation_failed', errors: [{ path: `chains.${index}`, message: MESSAGES.chainDuplicateRef }] })
}

/**
 * Turns refs (ids or names) into chain ids, in ref order. A name matches by `chainKey`; a missing name is created at the
 * end of the order (200 chains at most). An id that is not the user's chain is `400 validation_failed` at
 * `chains.<i>.chainId`. Takes the per-user lock, so it is safe to call inside any write transaction.
 */
export async function resolveChains(tx: DbOrTx, userId: string, refs: readonly ChainRef[], r: ChainsRepo = chainsRepo): Promise<string[]> {
  await lockChains(tx, userId)
  const existing = await r.listChains(tx, userId)
  const byId = new Set(existing.map((c) => c.id))
  const byKey = new Map(existing.map((c) => [c.nameKey, c.id]))
  let next = existing.length
  const ids: string[] = []
  for (const [index, ref] of refs.entries()) {
    if ('chainId' in ref) {
      if (!byId.has(ref.chainId)) {
        throw new AppError({
          status: 400,
          code: 'validation_failed',
          errors: [{ path: `chains.${index}.chainId`, message: MESSAGES.chainNotFound }],
        })
      }
      duplicateOf(ids, ref.chainId, index)
      ids.push(ref.chainId)
      continue
    }
    const name = ref.name.trim()
    const key = chainKey(name)
    let id = byKey.get(key)
    if (id === undefined) {
      if (next >= CHAIN_LIMITS.chainsPerUser) throw chainLimitError()
      id = uuidv7()
      await r.insertChain(tx, { id, userId, name, nameKey: key, description: null, order: next++ })
      byKey.set(key, id)
      byId.add(id)
    }
    duplicateOf(ids, id, index)
    ids.push(id)
  }
  return ids
}

/**
 * Makes `refs` the stock's whole set of memberships (a later ref to the same chain wins).
 * More than 20 is `400 validation_failed` on `chains`. Returns whether the set or a position changed.
 */
export async function replaceMemberships(
  tx: DbOrTx,
  userId: string,
  stockId: string,
  refs: readonly MembershipRef[],
  r: ChainsRepo = chainsRepo,
): Promise<{ changed: boolean }> {
  await lockChains(tx, userId)
  const wanted = new Map(refs.map((x) => [x.chainId, x.position]))
  if (wanted.size > CHAIN_LIMITS.chainsPerStock) {
    throw new AppError({ status: 400, code: 'validation_failed', errors: [{ path: 'chains', message: MESSAGES.stockChainLimit }] })
  }
  const current = new Map((await r.stockMemberships(tx, userId, stockId)).map((m) => [m.chainId, m.position]))
  const remove = [...current.keys()].filter((id) => !wanted.has(id))
  const upserts = [...wanted].filter(([id, position]) => !current.has(id) || current.get(id) !== position).map(([chainId, position]) => ({ chainId, position }))
  if (remove.length === 0 && upserts.length === 0) return { changed: false }
  await r.setStockMemberships(tx, userId, stockId, upserts, remove)
  return { changed: true }
}
