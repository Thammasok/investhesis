import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { z } from 'zod'
import { ChainAddStocks, ChainInput, ChainMove, ChainPatch, ChainRemoveStocks, ChainRename, ChainRestore, MembershipPatch } from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { requireIdentity } from '../../plugins/authenticate.ts'
import * as service from './chains.service.ts'

// Postgres text cannot hold NUL; refuse it here so it is a 400, not a 500.
const Body = ChainRename.superRefine((v, ctx) => {
  for (const key of ['from', 'to'] as const) {
    if (typeof v[key] === 'string' && v[key].includes('\u0000')) {
      ctx.addIssue({ code: 'custom', path: [key], message: 'must not contain a NUL character' })
    }
  }
})

const RenameOut = z.object({ name: z.string(), changed: z.number().int(), merged: z.boolean() })
const ProblemOut = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  detail: z.string().optional(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  existingId: z.string().optional(),
  existingName: z.string().optional(),
  existingCount: z.number().int().optional(),
  overlap: z.number().int().optional(),
  stockIds: z.array(z.string()).optional(),
  requestId: z.string().optional(),
})

const Position = z.enum(['Upstream', 'Midstream', 'Downstream', 'Integrated']).nullable()
const ChainOut = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  order: z.number().int(),
  stockCount: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
const Id = z.object({ id: z.uuid() })
const IdStock = z.object({ id: z.uuid(), stockId: z.uuid() })
const RestoreOut = z.object({
  chain: z.object({ id: z.string(), name: z.string(), description: z.string().nullable(), order: z.number().int(), createdAt: z.string() }),
  members: z.array(z.object({ stockId: z.string(), position: Position, addedAt: z.string() })),
})

const E = { 400: ProblemOut, 401: ProblemOut, 404: ProblemOut, 409: ProblemOut }
const tags = ['chains']

export const chainsRoutes: FastifyPluginAsync<{ db: Db | undefined; repo?: Partial<service.ChainsRepo> | undefined }> = async (app, { db, repo }) => {
  const r = app.withTypeProvider<ZodTypeProvider>()
  const rp = { ...service.chainsRepo, ...repo }
  const need = (): Db => {
    if (!db) throw new AppError({ status: 503, code: 'db_unavailable' })
    return db
  }

  r.post(
    '/chains/rename',
    { schema: { tags, body: Body, response: { 200: RenameOut, ...E } } },
    async (req) => service.renameChain(need(), requireIdentity(req).userId, req.body, rp),
  )

  r.get('/chains', { schema: { tags, response: { 200: z.object({ chains: z.array(ChainOut) }), 401: E[401] } } }, async (req) =>
    service.listChains(need(), requireIdentity(req).userId, rp),
  )

  r.post('/chains', { schema: { tags, body: ChainInput, response: { 201: ChainOut, ...E } } }, async (req, reply) => {
    const created = await service.createChain(need(), requireIdentity(req).userId, req.body, rp)
    return reply.code(201).header('location', `/chains/${created.id}`).send(created)
  })

  r.post(
    '/chains/restore',
    { schema: { tags, body: ChainRestore, response: { 201: z.object({ chain: ChainOut, members: z.number().int(), skipped: z.number().int() }), ...E } } },
    async (req, reply) => reply.code(201).send(await service.restoreChain(need(), requireIdentity(req).userId, req.body, rp)),
  )

  r.patch(
    '/chains/:id',
    {
      schema: {
        tags,
        params: Id,
        body: ChainPatch,
        response: { 200: z.object({ chain: ChainOut, merged: z.object({ fromId: z.string(), moved: z.number().int(), overlap: z.number().int() }).nullable() }), ...E },
      },
    },
    async (req) => service.editChain(need(), requireIdentity(req).userId, req.params.id, req.body, rp),
  )

  r.post('/chains/:id/move', { schema: { tags, params: Id, body: ChainMove, response: { 200: z.object({ order: z.number().int() }), ...E } } }, async (req) =>
    service.moveChain(need(), requireIdentity(req).userId, req.params.id, req.body, rp),
  )

  r.delete('/chains/:id', { schema: { tags, params: Id, response: { 200: RestoreOut, ...E } } }, async (req) =>
    service.deleteChain(need(), requireIdentity(req).userId, req.params.id, rp),
  )

  r.post(
    '/chains/:id/stocks',
    { schema: { tags, params: Id, body: ChainAddStocks, response: { 200: z.object({ added: z.array(z.string()), alreadyIn: z.array(z.string()) }), ...E } } },
    async (req) => service.addStocks(need(), requireIdentity(req).userId, req.params.id, req.body, rp),
  )

  r.post(
    '/chains/:id/stocks/remove',
    { schema: { tags, params: Id, body: ChainRemoveStocks, response: { 200: z.object({ removed: z.number().int() }), ...E } } },
    async (req) => service.removeStocks(need(), requireIdentity(req).userId, req.params.id, req.body.stockIds, rp),
  )

  r.patch(
    '/chains/:id/stocks/:stockId',
    {
      schema: {
        tags,
        params: IdStock,
        body: MembershipPatch,
        response: { 200: z.object({ chainId: z.string(), name: z.string(), order: z.number().int(), position: Position }), ...E },
      },
    },
    async (req) => service.moveMembership(need(), requireIdentity(req).userId, req.params.id, req.params.stockId, req.body.position, rp),
  )

  r.delete(
    '/chains/:id/stocks/:stockId',
    {
      schema: {
        tags,
        params: IdStock,
        response: { 200: z.object({ chainId: z.string(), stockId: z.string(), position: Position, addedAt: z.string() }), ...E },
      },
    },
    async (req) => service.removeMembership(need(), requireIdentity(req).userId, req.params.id, req.params.stockId, rp),
  )
}
