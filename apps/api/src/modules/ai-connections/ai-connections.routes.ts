import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { z } from 'zod'
import { AI_PROVIDER_IDS, AI_CHECK_STATUSES, AiActivePut, AiConnectionPut } from '@investhesis/domain'
import type { Config } from '../../config/env.ts'
import type { Db } from '../../db/client.ts'
import type { AiProviderPort } from '../../integrations/ai/index.ts'
import { AppError } from '../../lib/app-error.ts'
import { requireIdentity } from '../../plugins/authenticate.ts'
import { defaultRepo, type AiConnectionsRepo } from './ai-connections.repository.ts'
import * as service from './ai-connections.service.ts'
import { createCheckLimiter } from './check-limiter.ts'

const ConnectionOut = z.object({
  provider: z.enum(AI_PROVIDER_IDS),
  model: z.string(),
  keyHint: z.string(),
  active: z.boolean(),
  check: z.object({ status: z.enum(AI_CHECK_STATUSES), checkedAt: z.string() }).nullable(),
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
  requestId: z.string().optional(),
})

const ProviderParams = z.object({ provider: z.enum(AI_PROVIDER_IDS) })
const tags = ['ai']

export type AiRoutesOptions = {
  db: Db | undefined
  config: Pick<Config, 'aiKeySecret'>
  providers: Record<'anthropic' | 'openai' | 'gemini', AiProviderPort>
  now: () => Date
  repo?: Partial<AiConnectionsRepo> | undefined
}

export const aiConnectionsRoutes: FastifyPluginAsync<AiRoutesOptions> = async (app, opts) => {
  const r = app.withTypeProvider<ZodTypeProvider>()
  const limiter = createCheckLimiter(opts.now)
  const repo = { ...defaultRepo, ...opts.repo }
  const deps = (log: { warn(o: object, m: string): void }): service.AiDeps => {
    if (!opts.db) throw new AppError({ status: 503, code: 'db_unavailable' })
    return {
      db: opts.db,
      secret: opts.config.aiKeySecret,
      providers: opts.providers,
      limiter,
      now: opts.now,
      repo,
      warn: (provider, msg) => log.warn({ provider }, msg),
    }
  }
  const errs = { 400: ProblemOut, 401: ProblemOut, 404: ProblemOut, 429: ProblemOut, 500: ProblemOut, 503: ProblemOut }

  r.get(
    '/ai/connections',
    { schema: { tags, response: { 200: z.object({ available: z.boolean(), connections: z.array(ConnectionOut) }), 401: ProblemOut } } },
    async (req) => service.list(deps(req.log), requireIdentity(req).userId),
  )

  r.put(
    '/ai/connections/:provider',
    { schema: { tags, params: ProviderParams, body: AiConnectionPut, response: { 200: ConnectionOut, ...errs } } },
    async (req) => service.save(deps(req.log), requireIdentity(req).userId, req.params.provider, req.body),
  )

  r.post(
    '/ai/connections/:provider/check',
    { schema: { tags, params: ProviderParams, response: { 200: ConnectionOut, ...errs } } },
    async (req) => service.check(deps(req.log), requireIdentity(req).userId, req.params.provider),
  )

  r.put(
    '/ai/active',
    { schema: { tags, body: AiActivePut, response: { 200: z.object({ connections: z.array(ConnectionOut) }), ...errs } } },
    async (req) => service.activate(deps(req.log), requireIdentity(req).userId, req.body.provider),
  )

  r.delete(
    '/ai/connections/:provider',
    { schema: { tags, params: ProviderParams, response: { 204: z.null(), 400: ProblemOut, 401: ProblemOut, 500: ProblemOut } } },
    async (req, reply) => {
      await service.remove(deps(req.log), requireIdentity(req).userId, req.params.provider)
      return reply.code(204).send(null)
    },
  )
}
