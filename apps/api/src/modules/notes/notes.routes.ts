import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { z } from 'zod'
import { charLength } from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { requireIdentity } from '../../plugins/authenticate.ts'
import * as service from './notes.service.ts'

const StockOut = z.object({ ticker: z.string(), name: z.string(), market: z.enum(['US', 'TH']) })
const SummaryOut = z.object({
  id: z.uuid(),
  stockId: z.uuid(),
  stock: StockOut,
  title: z.string(),
  excerpt: z.string(),
  pinned: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
// The body is a strict document checked by the domain on the way in; it is passed through as stored.
const NoteOut = SummaryOut.extend({ body: z.unknown() })

const ProblemOut = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  detail: z.string().optional(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  requestId: z.string().optional(),
  scope: z.enum(['stock', 'investor']).optional(),
  limit: z.number().optional(),
})

const IdParams = z.object({ id: z.uuid() })
const StockParams = z.object({ stockId: z.uuid() })
const ListQuery = z.object({
  q: z
    .string()
    .trim()
    .refine((s) => charLength(s) >= 1 && charLength(s) <= 200, 'must be 1 to 200 characters')
    .optional(),
  stockId: z.uuid().optional(),
})
const tags = ['notes']
// Bodies are checked in the service with the domain schemas, so a message and path come from one rule set.
const AnyBody = z.unknown()

export const notesRoutes: FastifyPluginAsync<{ db: Db | undefined; now: () => Date }> = async (app, { db, now }) => {
  const r = app.withTypeProvider<ZodTypeProvider>()
  const need = (): Db => {
    if (!db) throw new AppError({ status: 503, code: 'db_unavailable' })
    return db
  }
  const errs = { 400: ProblemOut, 401: ProblemOut, 404: ProblemOut }

  r.get(
    '/notes',
    { schema: { tags, querystring: ListQuery, response: { 200: z.object({ items: z.array(SummaryOut), total: z.number().int() }), 400: ProblemOut, 401: ProblemOut } } },
    async (req) => service.listAll(need(), requireIdentity(req).userId, req.query),
  )

  r.get(
    '/stocks/:stockId/notes',
    { schema: { tags, params: StockParams, response: { 200: z.object({ items: z.array(SummaryOut) }), ...errs } } },
    async (req) => service.listForStock(need(), requireIdentity(req).userId, req.params.stockId),
  )

  r.post(
    '/notes/restore',
    { schema: { tags, body: AnyBody, response: { 201: NoteOut, ...errs, 409: ProblemOut } } },
    async (req, reply) => reply.code(201).send(await service.restore(need(), requireIdentity(req).userId, req.body)),
  )

  r.get('/notes/:id', { schema: { tags, params: IdParams, response: { 200: NoteOut, ...errs } } }, async (req) =>
    service.get(need(), requireIdentity(req).userId, req.params.id),
  )

  r.post(
    '/stocks/:stockId/notes',
    { schema: { tags, params: StockParams, body: AnyBody, response: { 201: NoteOut, ...errs, 409: ProblemOut } } },
    async (req, reply) => reply.code(201).send(await service.create(need(), now, requireIdentity(req).userId, req.params.stockId, req.body)),
  )

  r.patch(
    '/notes/:id',
    { schema: { tags, params: IdParams, body: AnyBody, response: { 200: NoteOut, ...errs } } },
    async (req) => service.update(need(), now, requireIdentity(req).userId, req.params.id, req.body),
  )

  r.put(
    '/notes/:id/pin',
    { schema: { tags, params: IdParams, body: AnyBody, response: { 200: z.object({ id: z.uuid(), pinned: z.boolean() }), ...errs } } },
    async (req) => service.pin(need(), requireIdentity(req).userId, req.params.id, req.body),
  )

  r.delete(
    '/notes/:id',
    { schema: { tags, params: IdParams, response: { 200: z.object({ snapshot: NoteOut }), ...errs } } },
    async (req) => service.remove(need(), requireIdentity(req).userId, req.params.id),
  )
}
