import { CHAIN_LIMITS, chainKey, MESSAGES, type ChainAddStocks, type ChainInput, type ChainMove, type ChainPatch, type ChainRestore } from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { uuidv7 } from '../../lib/ids.ts'
import { lockChains } from './chain-lock.ts'
import { chainLimitError, chainsRepo, type ChainsRepo } from './chain-refs.ts'
import type { ChainRecord, Position } from './chains.repository.ts'

export { chainsRepo, type ChainsRepo }

// ---- Managed chains ----

export type ChainOut = { id: string; name: string; description: string | null; order: number; stockCount: number; createdAt: string; updatedAt: string }
export type StockChainOut = { chainId: string; name: string; order: number; position: Position | null }

const toOut = (c: ChainRecord): ChainOut => ({
  id: c.id,
  name: c.name,
  description: c.description,
  order: c.order,
  stockCount: c.stockCount,
  createdAt: c.createdAt,
  updatedAt: c.updatedAt,
})

const notFound = () => new AppError({ status: 404, code: 'not_found' })

async function mustFind(tx: Parameters<Parameters<Db['transaction']>[0]>[0], r: ChainsRepo, userId: string, id: string): Promise<ChainRecord> {
  const chain = await r.findChain(tx, userId, id)
  if (!chain) throw notFound()
  return chain
}

export async function listChains(db: Db, userId: string, r: ChainsRepo = chainsRepo): Promise<{ chains: ChainOut[] }> {
  return { chains: (await r.listChains(db, userId)).map(toOut) }
}

export async function createChain(db: Db, userId: string, input: ChainInput, r: ChainsRepo = chainsRepo): Promise<ChainOut> {
  return await db.transaction(async (tx) => {
    await lockChains(tx, userId)
    const all = await r.listChains(tx, userId)
    const key = chainKey(input.name)
    const same = all.find((c) => c.nameKey === key)
    if (same) throw chainExists(same, 0)
    if (all.length >= CHAIN_LIMITS.chainsPerUser) throw chainLimitError()
    const id = uuidv7()
    await r.insertChain(tx, { id, userId, name: input.name, nameKey: key, description: input.description ?? null, order: all.length })
    return toOut(await mustFind(tx, r, userId, id))
  })
}

const chainExists = (existing: ChainRecord, overlap: number) =>
  new AppError({
    status: 409,
    code: 'chain_exists',
    detail: MESSAGES.chainExists(existing.name, existing.stockCount),
    extensions: { existingId: existing.id, existingName: existing.name, existingCount: existing.stockCount, overlap },
  })

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
type EditResult = { chain: ChainOut; merged: { fromId: string; moved: number; overlap: number } | null }

export async function editChain(db: Db, userId: string, id: string, patch: ChainPatch, r: ChainsRepo = chainsRepo): Promise<EditResult> {
  return await db.transaction((tx) => editChainTx(tx, userId, id, patch, r))
}

async function editChainTx(tx: Tx, userId: string, id: string, patch: ChainPatch, r: ChainsRepo): Promise<EditResult> {
  {
    await lockChains(tx, userId)
    const chain = await mustFind(tx, r, userId, id)
    const name = patch.name
    const key = name === undefined ? chain.nameKey : chainKey(name)
    const target = name !== undefined && key !== chain.nameKey ? (await r.listChains(tx, userId)).find((c) => c.nameKey === key) : undefined

    if (!target) {
      const set: { name?: string; nameKey?: string; description?: string | null } = {}
      if (name !== undefined && name !== chain.name) Object.assign(set, { name, nameKey: key })
      if (patch.description !== undefined && patch.description !== chain.description) set.description = patch.description
      await r.updateChain(tx, userId, id, set)
      if (set.name !== undefined) await r.mirrorLegacyColumns(tx, userId, (await r.listMembers(tx, userId, id)).map((m) => m.stockId))
      return { chain: toOut(await mustFind(tx, r, userId, id)), merged: null }
    }

    const overlap = await r.countOverlap(tx, userId, id, target.id)
    if (patch.merge !== true) throw chainExists(target, overlap)

    const fromMembers = (await r.listMembers(tx, userId, id)).map((m) => m.stockId)
    const moved = await r.copyMembers(tx, userId, id, target.id)
    await r.updateChain(tx, userId, target.id, {
      name: name as string,
      nameKey: key,
      description: patch.description !== undefined ? patch.description : (target.description ?? chain.description),
    })
    await r.deleteChain(tx, userId, id)
    await r.closeOrderGap(tx, userId, chain.order)
    await r.mirrorLegacyColumns(tx, userId, [...fromMembers, ...(await r.listMembers(tx, userId, target.id)).map((m) => m.stockId)])
    return { chain: toOut(await mustFind(tx, r, userId, target.id)), merged: { fromId: id, moved, overlap } }
  }
}

// ---- POST /chains/rename: the v1.0 contract as an adapter on the tables (removed in T-010) ----

export type RenameResult = { name: string; changed: number; merged: boolean }

export async function renameChain(db: Db, userId: string, input: { from: string; to: string; merge: boolean }, r: ChainsRepo = chainsRepo): Promise<RenameResult> {
  const { from, to, merge } = input
  return await db.transaction(async (tx) => {
    await lockChains(tx, userId)
    const all = await r.listChains(tx, userId)
    const source = all.find((c) => c.nameKey === chainKey(from))
    if (!source) throw new AppError({ status: 404, code: 'chain_not_found', detail: MESSAGES.chainNotFound })
    const target = chainKey(to) === source.nameKey ? undefined : all.find((c) => c.nameKey === chainKey(to))
    // Stocks whose chain name changes: those of the source (unless already spelled `to`) and of the folded-in target.
    const touched = new Set<string>()
    if (source.name !== to) for (const m of await r.listMembers(tx, userId, source.id)) touched.add(m.stockId)
    if (target && target.name !== to) for (const m of await r.listMembers(tx, userId, target.id)) touched.add(m.stockId)
    if (target && merge !== true) {
      throw new AppError({
        status: 409,
        code: 'chain_exists',
        detail: MESSAGES.chainExists(target.name, target.stockCount),
        extensions: { existingName: target.name, existingCount: target.stockCount },
      })
    }
    const edited = await editChainTx(tx, userId, source.id, { name: to, ...(merge ? { merge: true } : {}) }, r)
    await r.renameRows(tx, userId, [...touched], to)
    return { name: to, changed: touched.size, merged: edited.merged !== null }
  })
}

export async function moveChain(db: Db, userId: string, id: string, input: ChainMove, r: ChainsRepo = chainsRepo): Promise<{ order: number }> {
  return await db.transaction(async (tx) => {
    await lockChains(tx, userId)
    const chain = await mustFind(tx, r, userId, id)
    const all = await r.listChains(tx, userId)
    const neighbour = all.find((c) => c.order === chain.order + (input.direction === 'up' ? -1 : 1))
    if (!neighbour) return { order: chain.order }
    await r.setOrder(tx, userId, chain.id, neighbour.order)
    await r.setOrder(tx, userId, neighbour.id, chain.order)
    const ids = [...(await r.listMembers(tx, userId, chain.id)), ...(await r.listMembers(tx, userId, neighbour.id))].map((m) => m.stockId)
    await r.mirrorLegacyColumns(tx, userId, [...new Set(ids)])
    return { order: neighbour.order }
  })
}

export async function deleteChain(db: Db, userId: string, id: string, r: ChainsRepo = chainsRepo): Promise<ChainRestore> {
  return await db.transaction(async (tx) => {
    await lockChains(tx, userId)
    const chain = await mustFind(tx, r, userId, id)
    const members = await r.listMembers(tx, userId, id)
    await r.deleteChain(tx, userId, id)
    await r.closeOrderGap(tx, userId, chain.order)
    await r.mirrorLegacyColumns(tx, userId, members.map((m) => m.stockId))
    return {
      chain: { id, name: chain.name, description: chain.description, order: chain.order, createdAt: chain.createdAt },
      members: members.map((m) => ({ stockId: m.stockId, position: m.position, addedAt: m.addedAt })),
    }
  })
}

export async function restoreChain(
  db: Db,
  userId: string,
  input: ChainRestore,
  r: ChainsRepo = chainsRepo,
): Promise<{ chain: ChainOut; members: number; skipped: number }> {
  return await db.transaction(async (tx) => {
    await lockChains(tx, userId)
    const all = await r.listChains(tx, userId)
    const { chain, members } = input
    if (all.some((c) => c.id === chain.id)) {
      throw new AppError({ status: 409, code: 'chain_restored', detail: 'This chain was already restored.' })
    }
    const key = chainKey(chain.name)
    const same = all.find((c) => c.nameKey === key)
    if (same) throw chainExists(same, 0)
    if (all.length >= CHAIN_LIMITS.chainsPerUser) throw chainLimitError()

    const order = Math.min(chain.order, all.length)
    await r.shiftOrdersFrom(tx, userId, order)
    await r.insertChain(tx, { id: chain.id, userId, name: chain.name, nameKey: key, description: chain.description, order, createdAt: chain.createdAt })

    const unique = [...new Map(members.map((m) => [m.stockId, m])).values()]
    const owned = await r.ownedStockIds(tx, userId, unique.map((m) => m.stockId))
    const counts = await r.membershipCounts(tx, userId, [...owned])
    const keep = unique.filter((m) => owned.has(m.stockId) && (counts.get(m.stockId) ?? 0) < CHAIN_LIMITS.chainsPerStock)
    await r.insertMembers(tx, userId, chain.id, keep.map((m) => ({ stockId: m.stockId, position: m.position, addedAt: m.addedAt })))
    await r.mirrorLegacyColumns(tx, userId, keep.map((m) => m.stockId))
    return { chain: toOut(await mustFind(tx, r, userId, chain.id)), members: keep.length, skipped: members.length - keep.length }
  })
}

export async function addStocks(
  db: Db,
  userId: string,
  id: string,
  input: ChainAddStocks,
  r: ChainsRepo = chainsRepo,
): Promise<{ added: string[]; alreadyIn: string[] }> {
  return await db.transaction(async (tx) => {
    await lockChains(tx, userId)
    await mustFind(tx, r, userId, id)
    const owned = await r.ownedStockIds(tx, userId, input.stockIds)
    if (input.stockIds.some((s) => !owned.has(s))) throw notFound()
    const members = new Set((await r.listMembers(tx, userId, id)).map((m) => m.stockId))
    const alreadyIn = input.stockIds.filter((s) => members.has(s))
    const added = input.stockIds.filter((s) => !members.has(s))
    const counts = await r.membershipCounts(tx, userId, added)
    const over = added.filter((s) => (counts.get(s) ?? 0) >= CHAIN_LIMITS.chainsPerStock)
    if (over.length > 0) {
      throw new AppError({ status: 409, code: 'stock_chain_limit', detail: MESSAGES.stockChainLimit, extensions: { stockIds: over } })
    }
    await r.insertMembers(tx, userId, id, added.map((stockId) => ({ stockId, position: input.position })))
    await r.mirrorLegacyColumns(tx, userId, added)
    return { added, alreadyIn }
  })
}

export async function removeStocks(db: Db, userId: string, id: string, stockIds: string[], r: ChainsRepo = chainsRepo): Promise<{ removed: number }> {
  return await db.transaction(async (tx) => {
    await lockChains(tx, userId)
    await mustFind(tx, r, userId, id)
    const gone = await r.deleteMembers(tx, userId, id, stockIds)
    await r.mirrorLegacyColumns(tx, userId, gone)
    return { removed: gone.length }
  })
}

export async function moveMembership(
  db: Db,
  userId: string,
  id: string,
  stockId: string,
  position: Position | null,
  r: ChainsRepo = chainsRepo,
): Promise<StockChainOut> {
  return await db.transaction(async (tx) => {
    await lockChains(tx, userId)
    const chain = await mustFind(tx, r, userId, id)
    if (!(await r.updateMemberPosition(tx, userId, id, stockId, position))) throw notFound()
    await r.mirrorLegacyColumns(tx, userId, [stockId])
    return { chainId: id, name: chain.name, order: chain.order, position }
  })
}

export async function removeMembership(
  db: Db,
  userId: string,
  id: string,
  stockId: string,
  r: ChainsRepo = chainsRepo,
): Promise<{ chainId: string; stockId: string; position: Position | null; addedAt: string }> {
  return await db.transaction(async (tx) => {
    await lockChains(tx, userId)
    await mustFind(tx, r, userId, id)
    const member = await r.findMember(tx, userId, id, stockId)
    if (!member) throw notFound()
    await r.deleteMembers(tx, userId, id, [stockId])
    await r.mirrorLegacyColumns(tx, userId, [stockId])
    return { chainId: id, stockId, position: member.position, addedAt: member.addedAt }
  })
}
