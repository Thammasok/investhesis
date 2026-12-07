import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { z } from 'zod'
import type { Db } from '../../db/client.ts'
import { AppError } from '../../lib/app-error.ts'
import { requireIdentity } from '../../plugins/authenticate.ts'
import * as service from './portfolios.service.ts'

const PortfolioOut = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  heldStocks: z.number().int(),
  transactions: z.number().int(),
  costBasis: z.object({ USD: z.string().nullable(), THB: z.string().nullable() }),
})
const ProblemOut = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  detail: z.string().optional(),
  requestId: z.string().optional(),
})

export const portfoliosRoutes: FastifyPluginAsync<{ db: Db | undefined }> = async (app, { db }) => {
  const r = app.withTypeProvider<ZodTypeProvider>()
  const need = (): Db => {
    if (!db) throw new AppError({ status: 503, code: 'db_unavailable' })
    return db
  }

  r.get(
    '/portfolios',
    { schema: { tags: ['portfolios'], response: { 200: z.object({ items: z.array(PortfolioOut) }), 401: ProblemOut } } },
    async (req) => ({ items: await service.listPortfolios(need(), requireIdentity(req).userId) }),
  )
}
