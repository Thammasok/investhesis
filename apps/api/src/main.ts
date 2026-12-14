import { buildApp } from './app.ts'
import { ConfigError, loadConfig } from './config/env.ts'
import { startupWarnings } from './config/startup-warnings.ts'
import { createDb } from './db/client.ts'
import { installShutdown } from './lifecycle/shutdown.ts'

async function main() {
  const config = loadConfig()
  const db = createDb(config)
  const app = await buildApp({ config, db })
  installShutdown(app, {
    drainDelayMs: config.shutdownDrainDelayMs,
    timeoutMs: config.shutdownTimeoutMs,
  })
  for (const w of startupWarnings(config)) app.log.warn(w.fields, w.msg)
  await app.listen({ host: '0.0.0.0', port: config.port })
}

main().catch((err: unknown) => {
  if (err instanceof ConfigError) {
    process.stderr.write(`${err.message}\n`)
  } else {
    process.stderr.write(`fatal: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`)
  }
  process.exit(1)
})
