import { RELATION_LIMITS } from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { uuidv7 } from '../../lib/ids.ts'
import { lockRelations } from './relation-lock.ts'
import * as repo from './relations.repository.ts'
import { must, notFound } from './relations.service.ts'

export type WatchPointOut = repo.WatchPointRow
export type WatchPointSnapshot = { id: string; text: string; order?: number; createdAt: string; updatedAt: string }

const out = ({ stockId: _s, ...rest }: repo.WatchPointFull): WatchPointOut => rest
const limit = () => new AppError({ status: 409, code: 'watch_point_limit' })

export async function addWatchPoint(db: Db, userId: string, stockId: string, text: string) {
  return await db.transaction(async (tx) => {
    await lockRelations(tx, userId)
    if (!(await repo.stockExists(tx, userId, stockId))) throw notFound()
    const count = await repo.countWatchPoints(tx, userId, stockId)
    if (count >= RELATION_LIMITS.watchPointsPerStock) throw limit()
    const id = uuidv7()
    await repo.insertWatchPoint(tx, { id, userId, stockId, text, order: count })
    return { watchPoint: out(must(await repo.findWatchPoint(tx, userId, id))) }
  })
}

export async function editWatchPoint(db: Db, userId: string, id: string, text: string) {
  return await db.transaction(async (tx) => {
    await lockRelations(tx, userId)
    const point = await repo.findWatchPoint(tx, userId, id)
    if (!point) throw notFound()
    if (point.text !== text) await repo.updateWatchPointText(tx, userId, id, text)
    return { watchPoint: out(must(await repo.findWatchPoint(tx, userId, id))) }
  })
}

/** Swaps with the neighbour; at the end of the list nothing changes. */
export async function moveWatchPoint(db: Db, userId: string, id: string, direction: 'up' | 'down') {
  return await db.transaction(async (tx) => {
    await lockRelations(tx, userId)
    const point = await repo.findWatchPoint(tx, userId, id)
    if (!point) throw notFound()
    const neighbour = await repo.findWatchPointAt(tx, userId, point.stockId, point.order + (direction === 'up' ? -1 : 1))
    if (neighbour) {
      await repo.setWatchPointOrder(tx, userId, point.id, neighbour.order)
      await repo.setWatchPointOrder(tx, userId, neighbour.id, point.order)
    }
    return { watchPoint: out(must(await repo.findWatchPoint(tx, userId, id))) }
  })
}

export async function deleteWatchPoint(db: Db, userId: string, id: string) {
  return await db.transaction(async (tx) => {
    await lockRelations(tx, userId)
    const point = await repo.findWatchPoint(tx, userId, id)
    if (!point) throw notFound()
    await repo.deleteWatchPoint(tx, userId, id)
    await repo.shiftWatchPoints(tx, userId, point.stockId, point.order + 1, -1)
    return { watchPoint: out(point), index: point.order }
  })
}

/** Undo: puts a deleted point back at its old place, as it was (same id and times). */
export async function restoreWatchPoint(db: Db, userId: string, stockId: string, point: WatchPointSnapshot, index: number) {
  return await db.transaction(async (tx) => {
    await lockRelations(tx, userId)
    if (!(await repo.stockExists(tx, userId, stockId))) throw notFound()
    if (await repo.watchPointIdTaken(tx, point.id)) throw new AppError({ status: 409, code: 'watch_point_exists' })
    const count = await repo.countWatchPoints(tx, userId, stockId)
    if (count >= RELATION_LIMITS.watchPointsPerStock) throw limit()
    const at = Math.min(index, count)
    await repo.shiftWatchPoints(tx, userId, stockId, at, 1)
    await repo.insertWatchPoint(tx, { id: point.id, userId, stockId, text: point.text, order: at, createdAt: point.createdAt, updatedAt: point.updatedAt })
    return { watchPoint: out(must(await repo.findWatchPoint(tx, userId, point.id))) }
  })
}
