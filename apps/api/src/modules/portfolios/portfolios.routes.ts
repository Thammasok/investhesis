import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { z } from 'zod'
import { PortfolioInput, PortfolioMove, PortfolioPatch, PortfolioRestore } from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { requireIdentity } from '../../plugins/authenticate.ts'
import * as service from './portfolios.service.ts'

const PortfolioOut = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  currency: z.enum(['USD', 'THB']).nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  heldStocks: z.number().int(),
  transactions: z.number().int(),
  costBasis: z.object({ USD: z.string().nullable(), THB: z.string().nullable() }),
  cash: z.object({ THB: z.string(), USD: z.string() }),
})
const SnapshotOut = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  currency: z.enum(['USD', 'THB']).nullable(),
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
  existingId: z.string().optional(),
  existingName: z.string().optional(),
  limit: z.number().int().optional(),
  transactions: z.number().int().optional(),
  cashEntries: z.number().int().optional(),
  currency: z.string().optional(),
  date: z.string().optional(),
  missing: z.string().optional(),
  portfolioId: z.string().optional(),
  requestId: z.string().optional(),
})
const Id = z.object({ id: z.uuid() })
const E = { 400: ProblemOut, 401: ProblemOut, 404: ProblemOut, 409: ProblemOut }
const tags = ['portfolios']

export const portfoliosRoutes: FastifyPluginAsync<{ db: Db | undefined; repo?: Partial<service.PortfoliosRepo> | undefined }> = async (app, { db, repo }) => {
  const r = app.withTypeProvider<ZodTypeProvider>()
  const rp = { ...service.portfoliosRepo, ...repo }
  const need = (): Db => {
    if (!db) throw new AppError({ status: 503, code: 'db_unavailable' })
    return db
  }

  r.get('/portfolios', { schema: { tags, response: { 200: z.object({ items: z.array(PortfolioOut) }), 401: E[401] } } }, async (req) => ({
    items: await service.listPortfolios(need(), requireIdentity(req).userId, rp),
  }))

  r.post('/portfolios', { schema: { tags, body: PortfolioInput, response: { 201: PortfolioOut, ...E } } }, async (req, reply) => {
    const created = await service.createPortfolio(need(), requireIdentity(req).userId, req.body, rp)
    return reply.code(201).header('location', `/portfolios/${created.id}`).send(created)
  })

  r.post(
    '/portfolios/restore',
    { schema: { tags, body: PortfolioRestore, response: { 201: PortfolioOut, ...E } } },
    async (req, reply) => reply.code(201).send(await service.restorePortfolio(need(), requireIdentity(req).userId, req.body, rp)),
  )

  r.patch('/portfolios/:id', { schema: { tags, params: Id, body: PortfolioPatch, response: { 200: PortfolioOut, ...E } } }, async (req) =>
    service.patchPortfolio(need(), requireIdentity(req).userId, req.params.id, req.body, rp),
  )

  r.delete('/portfolios/:id', { schema: { tags, params: Id, response: { 200: z.object({ snapshot: SnapshotOut }), ...E } } }, async (req) =>
    service.deletePortfolio(need(), requireIdentity(req).userId, req.params.id, rp),
  )

  r.post(
    '/portfolios/:id/move',
    { schema: { tags, params: Id, body: PortfolioMove, response: { 200: z.object({ moved: z.number().int(), stocks: z.number().int() }), ...E } } },
    async (req) => service.movePortfolio(need(), requireIdentity(req).userId, req.params.id, req.body, rp),
  )
}
