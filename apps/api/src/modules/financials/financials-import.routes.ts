import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { z } from 'zod'
import { FREQUENCIES, LIMITS, STATEMENTS } from '@investhesis/domain'
import type { Db } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { requireIdentity } from '../../plugins/authenticate.ts'
import * as service from './financials-import.service.ts'
import { ProblemOut } from './problem.ts'
import type { FinancialsRepo } from './financials.service.ts'

const Issue = z.object({
  code: z.string(),
  path: z.string(),
  row: z.number().int().optional(),
  column: z.string().optional(),
  detail: z.string().optional(),
  file: z.string().optional(),
})
const Change = z.object({
  frequency: z.enum(FREQUENCIES),
  period: z.string(),
  key: z.string(),
  label: z.string(),
  from: z.string(),
  to: z.string(),
  fromSource: z.enum(['manual', 'provider']),
})
const Totals = z.object({ periodsAdded: z.number().int(), valuesAdded: z.number().int(), valuesChanged: z.number().int(), itemsAdded: z.number().int() })
const PreviewOut = z.object({
  files: z.array(
    z.object({
      name: z.string(),
      statement: z.enum(STATEMENTS).nullable(),
      frequencies: z.array(z.enum(FREQUENCIES)),
      periodsAdded: z.number().int(),
      ttmReplaced: z.number().int(),
      valuesAdded: z.number().int(),
      valuesChanged: z.array(Change),
      valuesChangedCount: z.number().int(),
      valuesUnchanged: z.number().int(),
      itemsAdded: z.number().int(),
      warnings: z.array(Issue),
      errors: z.array(Issue),
    }),
  ),
  totals: Totals,
  errors: z.array(Issue),
})

const StockParams = z.object({ stockId: z.uuid() })
const TemplateQuery = z.object({ statement: z.enum(STATEMENTS).default('income') })
const E = { 400: ProblemOut, 401: ProblemOut, 404: ProblemOut, 409: ProblemOut, 413: ProblemOut, 422: ProblemOut }

const tooManyFiles = () => new AppError({ status: 400, code: 'validation_failed', errors: [{ path: 'file', message: `send at most ${LIMITS.files} files` }] })

/** Text fields and one to three `file` parts, read into memory under per-route limits. */
async function readUploads(req: FastifyRequest): Promise<{ uploads: service.Upload[]; fields: Record<string, string> }> {
  if (!req.isMultipart()) throw new AppError({ status: 400, code: 'validation_failed', errors: [{ path: 'file', message: 'send the files as multipart "file" parts' }] })
  const uploads: service.Upload[] = []
  const fields: Record<string, string> = {}
  try {
    for await (const part of req.parts({ limits: { files: LIMITS.files, fileSize: LIMITS.fileBytes, fields: 20, parts: 40, fieldSize: 2048 } })) {
      if (part.type === 'file') {
        if (part.fieldname !== 'file') throw new AppError({ status: 400, code: 'validation_failed', errors: [{ path: part.fieldname, message: 'is not an accepted file field' }] })
        uploads.push({ name: part.filename, bytes: await part.toBuffer() })
      } else if (typeof part.value === 'string') fields[part.fieldname] = part.value
    }
  } catch (e) {
    if (e instanceof AppError) throw e
    const code = (e as { code?: string }).code
    if (code === 'FST_REQ_FILE_TOO_LARGE') throw new AppError({ status: 413, code: 'file_too_large', detail: 'A file is larger than 1 MB' })
    if (code === 'FST_FILES_LIMIT') throw tooManyFiles()
    if (code?.startsWith('FST_')) throw new AppError({ status: 400, code: 'bad_request', detail: (e as Error).message })
    throw e
  }
  if (uploads.length === 0) throw new AppError({ status: 400, code: 'validation_failed', errors: [{ path: 'file', message: 'is required' }] })
  return { uploads, fields }
}

export const financialsImportRoutes: FastifyPluginAsync<{ db: Db | undefined; now: () => Date; repo: FinancialsRepo }> = async (app, { db, now, repo }) => {
  const r = app.withTypeProvider<ZodTypeProvider>()
  const tags = ['financials']
  const need = (): Db => {
    if (!db) throw new AppError({ status: 503, code: 'db_unavailable' })
    return db
  }

  r.post('/stocks/:stockId/financials/import/preview', { schema: { tags, consumes: ['multipart/form-data'], params: StockParams, response: { 200: PreviewOut, ...E } } }, async (req) => {
    const { userId } = requireIdentity(req)
    const { uploads, fields } = await readUploads(req)
    return service.preview(need(), userId, req.params.stockId, uploads, fields, repo)
  })

  r.post('/stocks/:stockId/financials/import', { schema: { tags, consumes: ['multipart/form-data'], params: StockParams, response: { 200: Totals, ...E } } }, async (req) => {
    const { userId } = requireIdentity(req)
    const { uploads, fields } = await readUploads(req)
    return service.confirm(need(), now, userId, req.params.stockId, uploads, fields, repo)
  })

  r.get('/financials/template.json', { schema: { tags, querystring: TemplateQuery, produces: ['application/json'] } }, async (req, reply) => {
    requireIdentity(req)
    const { statement } = req.query
    return reply
      .header('content-type', 'application/json; charset=utf-8')
      .header('content-disposition', `attachment; filename="investhesis-financials-${statement}-template.json"`)
      .send(service.templateJson(statement))
  })

  r.get('/financials/template.csv', { schema: { tags, querystring: TemplateQuery, produces: ['text/csv'] } }, async (req, reply) => {
    requireIdentity(req)
    const { statement } = req.query
    return reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', `attachment; filename="investhesis-financials-${statement}-template.csv"`)
      .send(service.templateCsv(statement))
  })
}
