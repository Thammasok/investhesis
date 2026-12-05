import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { z } from 'zod'
import { WatchPointInput, WatchPointText } from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { requireIdentity } from '../../plugins/authenticate.ts'
import * as service from './watch-points.service.ts'

const ProblemOut = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  detail: z.string().optional(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  requestId: z.string().optional(),
})
const E = { 400: ProblemOut, 401: ProblemOut, 404: ProblemOut, 409: ProblemOut }
const tags = ['relations']

const WatchPointOut = z.object({ id: z.string(), text: z.string(), order: z.number().int(), createdAt: z.string(), updatedAt: z.string() })
const Id = z.object({ id: z.uuid() })
const StockId = z.object({ stockId: z.uuid() })
const iso = z.iso.datetime({ offset: true })
const Move = z.strictObject({ direction: z.enum(['up', 'down']) })
const Restore = z.strictObject({
  watchPoint: z.strictObject({ id: z.uuid(), text: WatchPointText, order: z.number().int().min(0).optional(), createdAt: iso, updatedAt: iso }),
  index: z.number().int().min(0).max(19),
})

export const watchPointsRoutes: FastifyPluginAsync<{ db: Db | undefined }> = async (app, { db }) => {
  const r = app.withTypeProvider<ZodTypeProvider>()
  const need = (): Db => {
    if (!db) throw new AppError({ status: 503, code: 'db_unavailable' })
    return db
  }

  r.post(
    '/stocks/:stockId/watch-points',
    { schema: { tags, params: StockId, body: WatchPointInput, response: { 201: z.object({ watchPoint: WatchPointOut }), ...E } } },
    async (req, reply) => reply.code(201).send(await service.addWatchPoint(need(), requireIdentity(req).userId, req.params.stockId, req.body.text)),
  )

  r.patch(
    '/watch-points/:id',
    { schema: { tags, params: Id, body: WatchPointInput, response: { 200: z.object({ watchPoint: WatchPointOut }), ...E } } },
    async (req) => service.editWatchPoint(need(), requireIdentity(req).userId, req.params.id, req.body.text),
  )

  r.post(
    '/watch-points/:id/move',
    { schema: { tags, params: Id, body: Move, response: { 200: z.object({ watchPoint: WatchPointOut }), ...E } } },
    async (req) => service.moveWatchPoint(need(), requireIdentity(req).userId, req.params.id, req.body.direction),
  )

  r.delete(
    '/watch-points/:id',
    { schema: { tags, params: Id, response: { 200: z.object({ watchPoint: WatchPointOut, index: z.number().int() }), 401: E[401], 404: E[404] } } },
    async (req) => service.deleteWatchPoint(need(), requireIdentity(req).userId, req.params.id),
  )

  r.post(
    '/stocks/:stockId/watch-points/restore',
    { schema: { tags, params: StockId, body: Restore, response: { 201: z.object({ watchPoint: WatchPointOut }), ...E } } },
    async (req, reply) =>
      reply.code(201).send(await service.restoreWatchPoint(need(), requireIdentity(req).userId, req.params.stockId, req.body.watchPoint, req.body.index)),
  )
}
