import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { z } from 'zod'
import { PartyRef } from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { requireIdentity } from '../../plugins/authenticate.ts'
import * as service from './paste.service.ts'

const ProblemOut = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  detail: z.string().optional(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  line: z.number().int().optional(),
  column: z.number().int().optional(),
  requestId: z.string().optional(),
})
const E = { 400: ProblemOut, 401: ProblemOut, 404: ProblemOut, 409: ProblemOut, 413: ProblemOut }
const tags = ['relations']

const StockId = z.object({ stockId: z.uuid() })
const Text = z.strictObject({ text: z.string() })
const PreviewParty = z.union([
  z.object({ type: z.literal('stock'), id: z.string(), market: z.string(), ticker: z.string(), name: z.string() }),
  z.object({ type: z.literal('company'), id: z.string(), name: z.string(), tickerText: z.string().nullable() }),
])
const PreviewEntry = z.object({
  index: z.number().int(),
  section: z.string(),
  kind: z.enum(['supplies', 'competes']),
  end: z.enum(['from', 'to']),
  name: z.string(),
  tickerText: z.string().nullable(),
  role: z.string().nullable(),
  criticality: z.string().nullable(),
  segment: z.string().nullable(),
  note: z.string().nullable(),
  relationText: z.string().nullable(),
  outcome: z.enum(['stock', 'ambiguous', 'company', 'new', 'exists', 'error']),
  match: PreviewParty.optional(),
  candidates: z.array(PreviewParty).optional(),
  tier2Guess: z.array(z.string()).optional(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
})
const Choice = z.strictObject({
  index: z.number().int().min(0),
  include: z.boolean(),
  match: PartyRef.optional(),
  tier2Customers: z.array(z.string()).max(50).optional(),
})
const Save = z.strictObject({ text: z.string(), choices: z.array(Choice).max(200), includeWatchPoints: z.boolean() })

export const pasteRoutes: FastifyPluginAsync<{ db: Db | undefined }> = async (app, { db }) => {
  const r = app.withTypeProvider<ZodTypeProvider>()
  const need = (): Db => {
    if (!db) throw new AppError({ status: 503, code: 'db_unavailable' })
    return db
  }

  r.post(
    '/stocks/:stockId/relations/paste/preview',
    {
      bodyLimit: 512 * 1024,
      schema: {
        tags,
        params: StockId,
        body: Text,
        response: {
          200: z.object({
            entries: z.array(PreviewEntry),
            suppliers: z.array(z.object({ key: z.string(), name: z.string(), tickerText: z.string().nullable() })),
            watchPoints: z.array(z.string()),
            focalMismatch: z.boolean(),
            ignored: z.array(z.string()),
            problems: z.array(z.object({ path: z.string(), message: z.string() })),
          }),
          ...E,
        },
      },
    },
    async (req) => service.previewPaste(need(), requireIdentity(req).userId, req.params.stockId, req.body.text),
  )

  r.post(
    '/stocks/:stockId/relations/paste',
    {
      bodyLimit: 512 * 1024,
      schema: {
        tags,
        params: StockId,
        body: Save,
        response: { 201: z.object({ added: z.number().int(), companiesCreated: z.number().int(), watchPointsAdded: z.number().int(), skipped: z.number().int() }), ...E },
      },
    },
    async (req, reply) =>
      reply.code(201).send(await service.savePaste(need(), requireIdentity(req).userId, req.params.stockId, req.body.text, req.body.choices, req.body.includeWatchPoints)),
  )
}
