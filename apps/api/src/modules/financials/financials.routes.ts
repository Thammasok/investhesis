import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { z } from 'zod'
import { FINANCIAL_CURRENCIES, FREQUENCIES, LINE_ITEM_KINDS, STATEMENTS, VALUE_SOURCES } from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { requireIdentity } from '../../plugins/authenticate.ts'
import * as service from './financials.service.ts'

const ProblemOut = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  detail: z.string().optional(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  existingId: z.string().optional(),
  limit: z.number().int().optional(),
  requestId: z.string().optional(),
})

const PeriodOut = z.object({
  id: z.uuid(),
  stockId: z.uuid(),
  statement: z.enum(STATEMENTS),
  frequency: z.enum(FREQUENCIES),
  ttm: z.boolean(),
  periodEnd: z.string().nullable(),
  currency: z.enum(FINANCIAL_CURRENCIES),
  fiscalLabel: z.string().nullable(),
  sourceNote: z.string().nullable(),
  retrievedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  values: z.record(z.string(), z.object({ value: z.string(), source: z.enum(VALUE_SOURCES) })),
})

const BlockOut = z.object({
  periods: z.array(
    z.object({
      id: z.uuid(),
      ttm: z.boolean(),
      periodEnd: z.string().nullable(),
      currency: z.enum(FINANCIAL_CURRENCIES),
      fiscalLabel: z.string().nullable(),
      sourceNote: z.string().nullable(),
      retrievedAt: z.string().nullable(),
      createdAt: z.string(),
      updatedAt: z.string(),
    }),
  ),
  values: z.record(z.string(), z.array(z.string().nullable())),
  provider: z.record(z.string(), z.array(z.number().int())),
})
const StatementOut = z.object({
  items: z.array(z.object({ key: z.string(), label: z.string(), parent: z.string().nullable(), kind: z.enum(LINE_ITEM_KINDS) })),
  annual: BlockOut,
  quarterly: BlockOut,
})
const ReadOut = z.object({ statements: z.object({ income: StatementOut, balance: StatementOut, cashflow: StatementOut }) })

const StockParams = z.object({ stockId: z.uuid() })
const PeriodParams = z.object({ stockId: z.uuid(), periodId: z.uuid() })
const E = { 400: ProblemOut, 401: ProblemOut, 404: ProblemOut, 409: ProblemOut }
const tags = ['financials']

// Bodies are checked in the service: the end-date bound depends on the clock, which a static schema cannot see.
const AnyBody = z.unknown()

export const financialsRoutes: FastifyPluginAsync<{ db: Db | undefined; now: () => Date; repo?: Partial<service.FinancialsRepo> | undefined }> = async (app, { db, now, repo }) => {
  const r = app.withTypeProvider<ZodTypeProvider>()
  const rp = { ...service.financialsRepo, ...repo }
  const need = (): Db => {
    if (!db) throw new AppError({ status: 503, code: 'db_unavailable' })
    return db
  }

  r.get('/stocks/:stockId/financials', { schema: { tags, params: StockParams, response: { 200: ReadOut, 400: E[400], 401: E[401], 404: E[404] } } }, async (req) =>
    service.read(need(), requireIdentity(req).userId, req.params.stockId, rp),
  )

  r.post('/stocks/:stockId/financials/periods', { schema: { tags, params: StockParams, body: AnyBody, response: { 201: PeriodOut, ...E } } }, async (req, reply) =>
    reply.code(201).send(await service.create(need(), now, requireIdentity(req).userId, req.params.stockId, req.body, rp)),
  )

  r.post('/stocks/:stockId/financials/periods/restore', { schema: { tags, params: StockParams, body: AnyBody, response: { 201: PeriodOut, ...E } } }, async (req, reply) =>
    reply.code(201).send(await service.restore(need(), now, requireIdentity(req).userId, req.params.stockId, req.body, rp)),
  )

  r.patch('/stocks/:stockId/financials/periods/:periodId', { schema: { tags, params: PeriodParams, body: AnyBody, response: { 200: PeriodOut, ...E } } }, async (req) =>
    service.update(need(), now, requireIdentity(req).userId, req.params.stockId, req.params.periodId, req.body, rp),
  )

  r.delete('/stocks/:stockId/financials/periods/:periodId', { schema: { tags, params: PeriodParams, response: { 200: z.object({ snapshot: PeriodOut }), ...E } } }, async (req) =>
    service.remove(need(), requireIdentity(req).userId, req.params.stockId, req.params.periodId, rp),
  )
}
