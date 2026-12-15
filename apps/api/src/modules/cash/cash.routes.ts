import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { z } from 'zod'
import { CASH_KINDS } from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { requireIdentity } from '../../plugins/authenticate.ts'
import type { CashRepo } from './cash.repository.ts'
import * as service from './cash.service.ts'

const Currency = z.enum(['USD', 'THB'])
const StockRef = z.object({ id: z.uuid(), ticker: z.string(), name: z.string(), market: z.string() })
const Balances = z.object({ THB: z.string(), USD: z.string() })

const EntryOut = z.object({
  id: z.uuid(),
  portfolioId: z.uuid(),
  kind: z.enum(CASH_KINDS),
  date: z.string(),
  time: z.string().nullable(),
  currency: Currency,
  amount: z.string(),
  rate: z.string().nullable(),
  amountReceived: z.string().nullable(),
  stockId: z.uuid().nullable(),
  stock: StockRef.nullable(),
  note: z.string().nullable(),
  seq: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

const Effects = { thb: z.string().nullable(), usd: z.string().nullable(), balanceThb: z.string(), balanceUsd: z.string() }
const LogRow = z.discriminatedUnion('source', [
  z.object({
    source: z.literal('cash'),
    id: z.uuid(),
    kind: z.enum(CASH_KINDS),
    date: z.string(),
    time: z.string().nullable(),
    currency: Currency,
    amount: z.string(),
    rate: z.string().nullable(),
    amountReceived: z.string().nullable(),
    stock: StockRef.nullable(),
    note: z.string().nullable(),
    seq: z.number().int(),
    createdAt: z.string(),
    updatedAt: z.string(),
    ...Effects,
  }),
  z.object({ source: z.literal('trade'), id: z.uuid(), kind: z.enum(['buy', 'sell']), date: z.string(), time: z.string().nullable(), stock: StockRef.nullable(), ...Effects }),
])

const ProblemOut = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  detail: z.string().optional(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  requestId: z.string().optional(),
  portfolioId: z.string().optional(),
  currency: z.string().optional(),
  date: z.string().optional(),
  missing: z.string().optional(),
  limit: z.number().optional(),
  field: z.string().optional(),
})

const PortfolioParams = z.object({ id: z.uuid() })
const EntryParams = z.object({ id: z.uuid(), entryId: z.uuid() })
const tags = ['cash']
// Bodies are checked in the service: the date bound depends on the clock and the patch on the stored kind.
const AnyBody = z.unknown()
const errors = { 400: ProblemOut, 401: ProblemOut, 404: ProblemOut, 409: ProblemOut }
const Saved = z.object({ entry: EntryOut, balances: Balances })

export const cashRoutes: FastifyPluginAsync<{ db: Db | undefined; now: () => Date; repo?: Partial<CashRepo> | undefined }> = async (app, { db, now, repo }) => {
  const r = app.withTypeProvider<ZodTypeProvider>()
  const need = (): Db => {
    if (!db) throw new AppError({ status: 503, code: 'db_unavailable' })
    return db
  }
  const rr = repo ? ({ ...service.defaultRepo, ...repo } as CashRepo) : service.defaultRepo

  r.get(
    '/portfolios/:id/cash',
    { schema: { tags, params: PortfolioParams, response: { 200: z.object({ balances: Balances, entries: z.array(LogRow) }), ...errors } } },
    async (req) => service.list(need(), requireIdentity(req).userId, req.params.id, rr),
  )

  r.post(
    '/portfolios/:id/cash',
    { schema: { tags, params: PortfolioParams, body: AnyBody, response: { 201: Saved, ...errors } } },
    async (req, reply) => reply.code(201).send(await service.create(need(), now, requireIdentity(req).userId, req.params.id, req.body, rr)),
  )

  r.post(
    '/portfolios/:id/cash/restore',
    { schema: { tags, params: PortfolioParams, body: AnyBody, response: { 201: Saved, ...errors } } },
    async (req, reply) => reply.code(201).send(await service.restore(need(), now, requireIdentity(req).userId, req.params.id, req.body, rr)),
  )

  r.patch(
    '/portfolios/:id/cash/:entryId',
    { schema: { tags, params: EntryParams, body: AnyBody, response: { 200: Saved, ...errors } } },
    async (req) => service.update(need(), now, requireIdentity(req).userId, req.params.id, req.params.entryId, req.body, rr),
  )

  r.delete(
    '/portfolios/:id/cash/:entryId',
    { schema: { tags, params: EntryParams, response: { 200: z.object({ snapshot: EntryOut, balances: Balances }), ...errors } } },
    async (req) => service.remove(need(), requireIdentity(req).userId, req.params.id, req.params.entryId, rr),
  )
}
