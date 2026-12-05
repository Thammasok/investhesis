import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { z } from 'zod'
import { OutsideCompanyPatch, RelationInput, RelationPatch, RelationRestore } from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { requireIdentity } from '../../plugins/authenticate.ts'
import * as service from './relations.service.ts'

const ProblemOut = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  detail: z.string().optional(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  existingRelationId: z.string().optional(),
  requestId: z.string().optional(),
})
const E = { 400: ProblemOut, 401: ProblemOut, 404: ProblemOut, 409: ProblemOut }
const tags = ['relations']

const Kind = z.enum(['supplies', 'competes'])
const PartyOut = z.union([
  z.object({ type: z.literal('stock'), id: z.string(), market: z.string(), ticker: z.string(), name: z.string(), held: z.boolean() }),
  z.object({ type: z.literal('company'), id: z.string(), name: z.string(), tickerText: z.string().nullable(), note: z.string().nullable() }),
])
const RelationOut = z.object({
  id: z.string(),
  kind: Kind,
  fromId: z.string(),
  toId: z.string(),
  role: z.string().nullable(),
  criticality: z.string().nullable(),
  segment: z.string().nullable(),
  note: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
const CompanyOut = z.object({ id: z.string(), name: z.string(), tickerText: z.string().nullable(), note: z.string().nullable(), createdAt: z.string(), updatedAt: z.string() })
const Parties = z.record(z.string(), PartyOut)
const Id = z.object({ id: z.uuid() })
const StockId = z.object({ stockId: z.uuid() })
const LinkBody = z.strictObject({ stockId: z.uuid(), dryRun: z.boolean().optional() })

export const relationsRoutes: FastifyPluginAsync<{ db: Db | undefined }> = async (app, { db }) => {
  const r = app.withTypeProvider<ZodTypeProvider>()
  const need = (): Db => {
    if (!db) throw new AppError({ status: 503, code: 'db_unavailable' })
    return db
  }

  r.get(
    '/stocks/:stockId/relations',
    {
      schema: {
        tags,
        params: StockId,
        response: {
          200: z.object({
            parties: Parties,
            relations: z.array(RelationOut),
            watchPoints: z.array(z.object({ id: z.string(), text: z.string(), order: z.number().int(), createdAt: z.string(), updatedAt: z.string() })),
          }),
          401: E[401],
          404: E[404],
        },
      },
    },
    async (req) => service.readStockRelations(need(), requireIdentity(req).userId, req.params.stockId),
  )

  r.get(
    '/relations',
    { schema: { tags, response: { 200: z.object({ relations: z.array(RelationOut), outsideCounts: z.record(z.string(), z.number().int()) }), 401: E[401] } } },
    async (req) => service.listRelations(need(), requireIdentity(req).userId),
  )

  r.get(
    '/outside-companies',
    {
      schema: {
        tags,
        response: {
          200: z.object({ companies: z.array(z.object({ type: z.literal('company'), id: z.string(), name: z.string(), tickerText: z.string().nullable(), note: z.string().nullable(), relationCount: z.number().int() })) }),
          401: E[401],
        },
      },
    },
    async (req) => service.listOutsideCompanies(need(), requireIdentity(req).userId),
  )

  r.post(
    '/relations',
    { schema: { tags, body: RelationInput, response: { 201: z.object({ relation: RelationOut, parties: Parties }), ...E } } },
    async (req, reply) => reply.code(201).send(await service.createRelation(need(), requireIdentity(req).userId, req.body)),
  )

  r.patch(
    '/relations/:id',
    { schema: { tags, params: Id, body: RelationPatch, response: { 200: z.object({ relation: RelationOut }), ...E } } },
    async (req) => service.patchRelation(need(), requireIdentity(req).userId, req.params.id, req.body),
  )

  r.delete(
    '/relations/:id',
    { schema: { tags, params: Id, response: { 200: z.object({ snapshot: z.object({ relations: z.array(RelationOut), companies: z.array(CompanyOut) }) }), 401: E[401], 404: E[404] } } },
    async (req) => service.deleteRelation(need(), requireIdentity(req).userId, req.params.id),
  )

  r.post(
    '/relations/restore',
    { schema: { tags, body: RelationRestore, response: { 201: z.object({ restored: z.object({ relations: z.number().int(), companies: z.number().int() }) }), ...E } } },
    async (req, reply) => reply.code(201).send(await service.restoreRelations(need(), requireIdentity(req).userId, req.body.snapshot)),
  )

  r.patch(
    '/outside-companies/:id',
    { schema: { tags, params: Id, body: OutsideCompanyPatch, response: { 200: z.object({ company: PartyOut }), ...E } } },
    async (req) => service.patchCompany(need(), requireIdentity(req).userId, req.params.id, req.body),
  )

  r.post(
    '/outside-companies/:id/link',
    { schema: { tags, params: Id, body: LinkBody, response: { 200: z.object({ moved: z.number().int(), merged: z.number().int(), dropped: z.number().int() }), ...E } } },
    async (req) => service.linkCompany(need(), requireIdentity(req).userId, req.params.id, req.body.stockId, req.body.dryRun === true),
  )
}
