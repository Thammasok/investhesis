import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { z } from 'zod'
import { TRANSACTION_TYPES } from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { requireIdentity } from '../../plugins/authenticate.ts'
import type { TransactionsRepo } from './transactions.repository.ts'
import * as service from './transactions.service.ts'

const TransactionOut = z.object({
  id: z.uuid(),
  portfolioId: z.uuid(),
  type: z.enum(TRANSACTION_TYPES),
  date: z.string(),
  time: z.string().nullable(),
  shares: z.string(),
  price: z.string(),
  fee: z.string().nullable(),
  currency: z.enum(['USD', 'THB']),
  note: z.string().nullable(),
  openingBalance: z.boolean(),
  seq: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

const StockRef = z.object({ id: z.uuid(), ticker: z.string(), name: z.string(), market: z.string() })
const PortfolioTransactionOut = TransactionOut.extend({ stock: StockRef })

const PositionOut = z.object({
  shares: z.string(),
  averageCost: z.string().nullable(),
  costBasis: z.string().nullable(),
  minBuyPrice: z.string().nullable(),
  maxBuyPrice: z.string().nullable(),
  count: z.number().int(),
  firstDate: z.string().nullable(),
  lastDate: z.string().nullable(),
  currency: z.enum(['USD', 'THB']).nullable(),
  soldOut: z.boolean(),
})

const PositionsOut = z.array(z.object({ portfolioId: z.uuid(), position: PositionOut }))

const ProblemOut = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  detail: z.string().optional(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  requestId: z.string().optional(),
  currency: z.string().optional(),
  date: z.string().optional(),
  limit: z.number().optional(),
  missing: z.string().optional(),
  portfolioId: z.string().optional(),
  field: z.string().optional(),
})

const PortfolioParams = z.object({ id: z.uuid() })
const StockParams = z.object({ stockId: z.uuid() })
const EntryParams = z.object({ stockId: z.uuid(), id: z.uuid() })
const tags = ['transactions']
// Bodies are checked in the service: the date bound depends on the clock, which a static schema cannot see.
const AnyBody = z.unknown()
const errors = { 400: ProblemOut, 401: ProblemOut, 404: ProblemOut, 409: ProblemOut }

export const transactionsRoutes: FastifyPluginAsync<{
  db: Db | undefined
  now: () => Date
  repo?: Partial<TransactionsRepo> | undefined
}> = async (app, { db, now, repo }) => {
  const r = app.withTypeProvider<ZodTypeProvider>()
  const need = (): Db => {
    if (!db) throw new AppError({ status: 503, code: 'db_unavailable' })
    return db
  }
  const rr = repo ? ({ ...service.defaultRepo, ...repo } as TransactionsRepo) : service.defaultRepo

  r.get(
    '/stocks/:stockId/transactions',
    {
      schema: {
        tags,
        params: StockParams,
        response: { 200: z.object({ position: PositionOut, positions: PositionsOut, heldUnknown: z.boolean(), transactions: z.array(TransactionOut) }), ...errors },
      },
    },
    async (req) => service.list(need(), requireIdentity(req).userId, req.params.stockId, rr),
  )

  r.get(
    '/portfolios/:id/transactions',
    { schema: { tags, params: PortfolioParams, response: { 200: z.object({ transactions: z.array(PortfolioTransactionOut) }), ...errors } } },
    async (req) => service.listForPortfolio(need(), requireIdentity(req).userId, req.params.id, rr),
  )

  r.post(
    '/stocks/:stockId/transactions',
    { schema: { tags, params: StockParams, body: AnyBody, response: { 201: z.object({ transaction: TransactionOut, position: PositionOut, positions: PositionsOut }), ...errors } } },
    async (req, reply) => {
      const out = await service.create(need(), now, requireIdentity(req).userId, req.params.stockId, req.body, rr)
      return reply.code(201).send(out)
    },
  )

  r.post(
    '/stocks/:stockId/transactions/restore',
    { schema: { tags, params: StockParams, body: AnyBody, response: { 201: z.object({ transaction: TransactionOut, position: PositionOut, positions: PositionsOut }), ...errors } } },
    async (req, reply) => {
      const out = await service.restore(need(), now, requireIdentity(req).userId, req.params.stockId, req.body, rr)
      return reply.code(201).send(out)
    },
  )

  r.patch(
    '/stocks/:stockId/transactions/:id',
    { schema: { tags, params: EntryParams, body: AnyBody, response: { 200: z.object({ transaction: TransactionOut, position: PositionOut, positions: PositionsOut }), ...errors } } },
    async (req) => service.update(need(), now, requireIdentity(req).userId, req.params.stockId, req.params.id, req.body, rr),
  )

  r.delete(
    '/stocks/:stockId/transactions/:id',
    { schema: { tags, params: EntryParams, response: { 200: z.object({ snapshot: TransactionOut, position: PositionOut, positions: PositionsOut }), ...errors } } },
    async (req) => service.remove(need(), requireIdentity(req).userId, req.params.stockId, req.params.id, rr),
  )
}
