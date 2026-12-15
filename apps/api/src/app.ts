import { serializerCompiler, validatorCompiler } from '@fastify/type-provider-zod'
import Fastify, { type FastifyInstance } from 'fastify'
import type { DestinationStream } from 'pino'
import type { Config } from './config/env.ts'
import type { Db } from './db/client.ts'
import { loggerOptions } from './lib/logger.ts'
import { chainsRoutes } from './modules/chains/chains.routes.ts'
import { relationsRoutes } from './modules/relations/relations.routes.ts'
import { pasteRoutes } from './modules/relations/paste.routes.ts'
import { watchPointsRoutes } from './modules/relations/watch-points.routes.ts'
import type { ChainsRepo } from './modules/chains/chains.service.ts'
import { exportsRoutes } from './modules/exports/exports.routes.ts'
import { importsRoutes } from './modules/imports/imports.routes.ts'
import type { ImportRepo } from './modules/imports/imports.service.ts'
import { listsRoutes } from './modules/lists/lists.routes.ts'
import { settingsRoutes } from './modules/settings/settings.routes.ts'
import type { PortfoliosRepo } from './modules/portfolios/portfolios.repository.ts'
import { portfoliosRoutes } from './modules/portfolios/portfolios.routes.ts'
import { cashRoutes } from './modules/cash/cash.routes.ts'
import type { CashRepo } from './modules/cash/cash.repository.ts'
import { transactionsRoutes } from './modules/transactions/transactions.routes.ts'
import type { TransactionsRepo } from './modules/transactions/transactions.repository.ts'
import { thesesRoutes } from './modules/theses/theses.routes.ts'
import { notesRoutes } from './modules/notes/notes.routes.ts'
import { financialsRoutes } from './modules/financials/financials.routes.ts'
import type { FinancialsRepo } from './modules/financials/financials.service.ts'
import { aiConnectionsRoutes } from './modules/ai-connections/ai-connections.routes.ts'
import type { AiConnectionsRepo } from './modules/ai-connections/ai-connections.repository.ts'
import { aiProvidersFor, type AiProviderPort } from './integrations/ai/index.ts'
import type { AiProvider } from '@investhesis/domain'
import { ceoRoutes } from './modules/ceo/ceo.routes.ts'
import { stocksRoutes } from './modules/stocks/stocks.routes.ts'
import { meRoutes } from './modules/me/me.routes.ts'
import { authenticatePlugin, identityResolverFor, type IdentityResolver } from './plugins/authenticate.ts'
import { errorHandlerPlugin } from './plugins/error-handler.ts'
import { healthPlugin, type DbHealth } from './plugins/health.ts'
import { multipartPlugin } from './plugins/multipart.ts'
import { openapiPlugin } from './plugins/openapi.ts'
import { genReqId, requestIdPlugin } from './plugins/request-id.ts'
import { securityPlugin } from './plugins/security.ts'

declare module 'fastify' {
  interface FastifyInstance {
    shuttingDown: boolean
  }
}

export type AppDeps = {
  config: Config
  /** Test seam: replaces repository calls of the import confirm to inject failures. */
  importRepo?: Partial<ImportRepo>
  /** Test seam: replaces repository calls of the chain rename to inject failures. */
  chainsRepo?: Partial<ChainsRepo>
  portfoliosRepo?: Partial<PortfoliosRepo>
  /** Test seam: replaces repository calls of the financials module to inject failures. */
  financialsRepo?: Partial<FinancialsRepo>
  /** Test seam: replaces repository calls of the transactions module to inject failures. */
  transactionsRepo?: Partial<TransactionsRepo>
  /** Test seam: replaces repository calls of the cash module to inject failures. */
  cashRepo?: Partial<CashRepo>
  /** Defaults to the real adapters (or the fake ones with AI_PROVIDERS=fake); tests pass their own. */
  aiProviders?: Record<AiProvider, AiProviderPort>
  /** Test seam: replaces repository calls of the ai-connections module to inject failures. */
  aiConnectionsRepo?: Partial<AiConnectionsRepo>
  db?: DbHealth & { close?(): Promise<void>; db?: Db }
  /** Defaults to the resolver for config.authMode; tests pass their own. */
  resolveIdentity?: IdentityResolver
  logStream?: DestinationStream
  /** Test seam: the clock that dates exports. */
  now?: () => Date
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const { config } = deps
  const app = Fastify({
    logger: { ...loggerOptions(config), ...(deps.logStream && { stream: deps.logStream }) },
    genReqId,
    requestIdHeader: false,
    trustProxy: config.trustProxy,
    forceCloseConnections: 'idle',
  })

  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)

  app.decorate('shuttingDown', false)
  if (deps.db?.close) {
    const { db } = deps
    app.addHook('onClose', async () => db.close?.())
  }

  await app.register(requestIdPlugin)
  await app.register(securityPlugin, { config })
  await app.register(errorHandlerPlugin)
  await app.register(openapiPlugin)
  await app.register(healthPlugin, { db: deps.db })
  await app.register(authenticatePlugin, { resolve: deps.resolveIdentity ?? identityResolverFor(config) })
  await app.register(multipartPlugin)
  await app.register(meRoutes)
  await app.register(listsRoutes, { db: deps.db?.db })
  await app.register(stocksRoutes, { db: deps.db?.db, now: deps.now ?? (() => new Date()) })
  await app.register(settingsRoutes, { db: deps.db?.db })
  await app.register(importsRoutes, { db: deps.db?.db, repo: deps.importRepo })
  await app.register(thesesRoutes, { db: deps.db?.db, now: deps.now ?? (() => new Date()) })
  await app.register(notesRoutes, { db: deps.db?.db, now: deps.now ?? (() => new Date()) })
  await app.register(ceoRoutes, { db: deps.db?.db, now: deps.now ?? (() => new Date()) })
  await app.register(financialsRoutes, { db: deps.db?.db, now: deps.now ?? (() => new Date()), repo: deps.financialsRepo })
  await app.register(portfoliosRoutes, { db: deps.db?.db, repo: deps.portfoliosRepo })
  await app.register(transactionsRoutes, { db: deps.db?.db, now: deps.now ?? (() => new Date()), repo: deps.transactionsRepo })
  await app.register(cashRoutes, { db: deps.db?.db, now: deps.now ?? (() => new Date()), repo: deps.cashRepo })
  await app.register(chainsRoutes, { db: deps.db?.db, repo: deps.chainsRepo })
  await app.register(relationsRoutes, { db: deps.db?.db })
  await app.register(watchPointsRoutes, { db: deps.db?.db })
  await app.register(pasteRoutes, { db: deps.db?.db })
  await app.register(aiConnectionsRoutes, {
    db: deps.db?.db,
    config,
    providers: deps.aiProviders ?? aiProvidersFor(config, undefined, { info: (o, m) => app.log.info(o, m) }),
    now: deps.now ?? (() => new Date()),
    repo: deps.aiConnectionsRepo,
  })
  await app.register(exportsRoutes, { db: deps.db?.db, now: deps.now ?? (() => new Date()) })

  return app
}
