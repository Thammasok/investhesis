import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { z } from 'zod'
import { CEO_STYLES } from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { requireIdentity } from '../../plugins/authenticate.ts'
import * as service from './ceo.service.ts'

const CeoYearOut = z.object({
  id: z.uuid(),
  stockId: z.uuid(),
  year: z.number().int(),
  ceoName: z.string(),
  style: z.enum(CEO_STYLES),
  note: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

const ProblemOut = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  detail: z.string().optional(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  existingId: z.string().nullable().optional(),
  requestId: z.string().optional(),
})

const StockParams = z.object({ stockId: z.uuid() })
const RowParams = z.object({ stockId: z.uuid(), ceoYearId: z.uuid() })
const tags = ['ceo']

// Bodies are checked in the service: the year bound depends on the clock, which a static schema cannot see.
const AnyBody = z.unknown()

export const ceoRoutes: FastifyPluginAsync<{ db: Db | undefined; now: () => Date }> = async (app, { db, now }) => {
  const r = app.withTypeProvider<ZodTypeProvider>()
  const need = (): Db => {
    if (!db) throw new AppError({ status: 503, code: 'db_unavailable' })
    return db
  }

  r.get(
    '/stocks/:stockId/ceo-years',
    { schema: { tags, params: StockParams, response: { 200: z.object({ items: z.array(CeoYearOut) }), 400: ProblemOut, 401: ProblemOut, 404: ProblemOut } } },
    async (req) => ({ items: await service.list(need(), requireIdentity(req).userId, req.params.stockId) }),
  )

  r.post(
    '/stocks/:stockId/ceo-years',
    { schema: { tags, params: StockParams, body: AnyBody, response: { 201: CeoYearOut, 400: ProblemOut, 401: ProblemOut, 404: ProblemOut, 409: ProblemOut } } },
    async (req, reply) => {
      const created = await service.create(need(), now, requireIdentity(req).userId, req.params.stockId, req.body)
      return reply.code(201).send(created)
    },
  )

  r.post(
    '/stocks/:stockId/ceo-years/restore',
    { schema: { tags, params: StockParams, body: AnyBody, response: { 201: CeoYearOut, 400: ProblemOut, 401: ProblemOut, 404: ProblemOut, 409: ProblemOut } } },
    async (req, reply) => {
      const restored = await service.restore(need(), now, requireIdentity(req).userId, req.params.stockId, req.body)
      return reply.code(201).send(restored)
    },
  )

  r.patch(
    '/stocks/:stockId/ceo-years/:ceoYearId',
    { schema: { tags, params: RowParams, body: AnyBody, response: { 200: CeoYearOut, 400: ProblemOut, 401: ProblemOut, 404: ProblemOut, 409: ProblemOut } } },
    async (req) => service.update(need(), now, requireIdentity(req).userId, req.params.stockId, req.params.ceoYearId, req.body),
  )

  r.delete(
    '/stocks/:stockId/ceo-years/:ceoYearId',
    { schema: { tags, params: RowParams, response: { 200: z.object({ snapshot: CeoYearOut }), 400: ProblemOut, 401: ProblemOut, 404: ProblemOut } } },
    async (req) => ({ snapshot: await service.remove(need(), requireIdentity(req).userId, req.params.stockId, req.params.ceoYearId) }),
  )
}
