import type { FastifyRequest } from 'fastify'
import { stdSerializers, type LoggerOptions } from 'pino'
import type { Config } from '../config/env.ts'

// Thesis text and target prices are private too (thesis-log NFR-004).
// Holdings are private (brief: shares and cost basis never leave the app), so keep them out of logs too.
const SECRET_KEYS = ['description', 'password', 'token', 'accessToken', 'refreshToken', 'shares', 'price', 'fee', 'firstBuy', 'transaction', 'averageCost', 'usdThbRate', 'holding', 'note', 'invalidation', 'targetPrice', 'ceoName', 'role', 'tickerText', 'text', 'values', 'value', 'label', 'fiscalLabel', 'sourceNote', 'title', 'body', 'excerpt', 'apiKey', 'ciphertext', 'nonce', 'amount', 'amountReceived', 'rate', 'deposit', 'balances']

export const REDACT_PATHS: readonly string[] = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers.referer', // the page address (chain name, search text, filters) rides along on same-origin calls
  'res.headers["set-cookie"]',
  ...SECRET_KEYS.flatMap((k) => [k, `*.${k}`, `*.*.${k}`]),
  // Chain names (value-chains NFR-206): a stock carries its chains, so cover the nesting depths the others use.
  'chains[*].name',
  '*.chains[*].name',
  '*.*.chains[*].name',
  // Portfolio names (portfolios NFR-004): a backup and a summary carry them; descriptions are in SECRET_KEYS.
  'portfolios[*].name',
  '*.portfolios[*].name',
  '*.*.portfolios[*].name',
  'entry.name',
  'snapshot.name',
  'existingName',
  '*.existingName',
  // Stock relations (NFR-305): outside company and party names.
  'companies[*].name',
  '*.companies[*].name',
  'parties.*.name',
  '*.parties.*.name',
  'newCompany.name',
  '*.newCompany.name',
  '*.*.newCompany.name',
  'entries[*].name',
  '*.entries[*].name',
]

/**
 * A Postgres error's `detail` ("Failing row contains (...)") and Drizzle's wrapper message (which lists the query
 * parameters) carry row values, so a database error is logged as its code, constraint, table and message only.
 */
function serializeError(err: unknown) {
  const pg = [err, (err as { cause?: unknown } | null)?.cause].find((e) => typeof (e as { code?: unknown } | null)?.code === 'string' && typeof (e as { severity?: unknown }).severity === 'string') as
    | { code: string; constraint?: string; table?: string; message: string }
    | undefined
  if (!pg) return stdSerializers.err(err as Error)
  return { type: 'DatabaseError', message: pg.message, code: pg.code, constraint: pg.constraint, table: pg.table }
}

/** A search text (`q`) is private (stock-notes NFR-003): its value never reaches a log line. */
export const redactQuery = (url: string): string => url.replace(/([?&]q=)[^&#]*/g, '$1[redacted]')

export function loggerOptions(config: Config): LoggerOptions {
  return {
    level: config.logLevel,
    // Fastify's default req serializer drops the headers; keep them so the redaction below is visible and testable.
    serializers: {
      err: serializeError,
      req: (req: FastifyRequest) => ({
        method: req.method,
        url: redactQuery(req.url),
        host: req.host,
        remoteAddress: req.ip,
        headers: req.headers,
      }),
    },
    redact: { paths: [...REDACT_PATHS], censor: '[redacted]' },
    ...(config.env === 'development' && { transport: { target: 'pino-pretty' } }),
  }
}
