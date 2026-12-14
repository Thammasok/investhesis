import { randomBytes as nodeRandomBytes } from 'node:crypto'
import { chmodSync, existsSync, linkSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { planDevSecret, SECRET_FILE, secretFileText } from './lib/dev-secret.ts'

/**
 * Makes apps/api/.env.dev-secrets once (ai-providers v1.1), before the API's dev command starts. Never overwrites,
 * never prints a value, always exits 0 so a problem with the secret cannot block `pnpm dev`.
 */
export function run({ root, env = process.env, randomBytes = nodeRandomBytes, log = console.log } = {}) {
  const read = (rel) => (existsSync(join(root, rel)) ? readFileSync(join(root, rel), 'utf8') : null)
  const envFiles = ['apps/api/.env', '.env']
    .map((name) => ({ name, text: read(name) }))
    .filter((f) => f.text !== null)
  const plan = () =>
    planDevSecret({ shellValue: env.AI_KEY_SECRET, envFiles, secretFile: read(SECRET_FILE) })

  let result = plan()
  try {
    if (result.kind === 'create') {
      const target = join(root, SECRET_FILE)
      const tmp = `${target}.${process.pid}.tmp`
      try {
        writeFileSync(tmp, secretFileText(randomBytes(32)), { mode: 0o600 })
        try {
          chmodSync(tmp, 0o600)
        } catch {
          // Windows has no POSIX modes.
        }
        // link fails when the target exists, so a second start can never replace the first one's secret.
        linkSync(tmp, target)
      } catch (err) {
        if (err?.code !== 'EEXIST') throw err
        result = plan()
      } finally {
        try {
          unlinkSync(tmp)
        } catch {
          // already gone
        }
      }
    }
  } catch (err) {
    log(`could not make ${SECRET_FILE} (${err?.code ?? 'error'}): the AI routes answer 503 until AI_KEY_SECRET is set`)
    return { kind: 'failed' }
  }
  log(result.message)
  return result
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  run({ root: join(dirname(fileURLToPath(import.meta.url)), '..') })
}
