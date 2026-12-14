import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { run } from '../ai-dev-secret.mjs'
import { readSecret, SECRET_FILE } from './dev-secret.ts'

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const b64 = (fill: number) => Buffer.alloc(32, fill).toString('base64')

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'ai-dev-secret-'))
  mkdirSync(join(root, 'apps/api'), { recursive: true })
  return root
}
const quiet = () => {}
const leftovers = (root: string) => readdirSync(join(root, 'apps/api')).filter((f) => f.endsWith('.tmp'))

describe('run', () => {
  it('TC-A-3010: makes the file once, mode 0600, and keeps it on the next start', () => {
    // Arrange
    const root = tempRoot()
    const bytes = [Buffer.alloc(32, 5), Buffer.alloc(32, 6)]
    const randomBytes = () => bytes.shift() ?? Buffer.alloc(32)
    // Act
    const first = run({ root, env: {}, randomBytes, log: quiet })
    const second = run({ root, env: {}, randomBytes, log: quiet })
    // Assert
    expect(first.kind).toBe('create')
    expect(second.kind).toBe('keep')
    const target = join(root, SECRET_FILE)
    expect(readSecret(readFileSync(target, 'utf8'))).toBe(b64(5))
    if (process.platform !== 'win32') expect(statSync(target).mode & 0o777).toBe(0o600)
    expect(leftovers(root)).toEqual([])
  })

  it('TC-A-3011: a second writer that loses the race keeps the first secret', () => {
    // Arrange: the file appears between the first read and the link
    const root = tempRoot()
    const target = join(root, SECRET_FILE)
    const randomBytes = () => {
      writeFileSync(target, `AI_KEY_SECRET=${b64(1)}\n`)
      return Buffer.alloc(32, 2)
    }
    // Act
    const result = run({ root, env: {}, randomBytes, log: quiet })
    // Assert
    expect(result.kind).toBe('keep')
    expect(readSecret(readFileSync(target, 'utf8'))).toBe(b64(1))
    expect(leftovers(root)).toEqual([])
  })

  it('TC-A-3012: the E2E servers environment makes no file', () => {
    // Arrange
    const root = tempRoot()
    const source = readFileSync(join(repo, 'scripts/e2e-servers.mjs'), 'utf8')
    expect(source).toContain('AI_KEY_SECRET: AI_TEST_SECRET')
    // Act
    const result = run({ root, env: { AI_KEY_SECRET: b64(3) }, log: quiet })
    // Assert
    expect(result.kind).toBe('use-shell')
    expect(existsSync(join(root, SECRET_FILE))).toBe(false)
  })

  it('TC-A-3015: a value in apps/api/.env makes no file, and an invalid file is left alone', () => {
    // Arrange
    const root = tempRoot()
    writeFileSync(join(root, 'apps/api/.env'), `AI_KEY_SECRET=${b64(4)}\n`)
    // Act / Assert
    expect(run({ root, env: {}, log: quiet }).kind).toBe('use-env-file')
    expect(existsSync(join(root, SECRET_FILE))).toBe(false)
    const other = tempRoot()
    writeFileSync(join(other, SECRET_FILE), 'AI_KEY_SECRET=abc\n')
    const lines: string[] = []
    expect(run({ root: other, env: {}, log: (l: string) => lines.push(l) }).kind).toBe('invalid')
    expect(readFileSync(join(other, SECRET_FILE), 'utf8')).toBe('AI_KEY_SECRET=abc\n')
    expect(lines).toHaveLength(1)
  })

  it('TC-A-3016: a failed write is reported without a value and never throws', () => {
    // Arrange: apps/api does not exist
    const root = mkdtempSync(join(tmpdir(), 'ai-dev-secret-'))
    const lines: string[] = []
    // Act
    const result = run({ root, env: {}, randomBytes: () => Buffer.alloc(32, 8), log: (l: string) => lines.push(l) })
    // Assert
    expect(result.kind).toBe('failed')
    expect(lines.join('\n')).not.toContain(b64(8))
  })
})

describe('dev command wiring', () => {
  const dev: string = JSON.parse(readFileSync(join(repo, 'apps/api/package.json'), 'utf8')).scripts.dev
  const flags = dev.match(/--env-file-if-exists=\S+/g) ?? []

  it('TC-A-3013: Node precedence of the dev command env files is shell, .env, root .env, then the secret file', () => {
    // Arrange: apps/api is the working folder, as for `pnpm dev:api`
    const root = tempRoot()
    const cwd = join(root, 'apps/api')
    const files = { '.env.dev-secrets': 'A', '../../.env': 'B', '.env': 'C' } as const
    const probe = "const v=process.env.AI_KEY_SECRET;console.log(v===undefined?'none':v)"
    const go = (env: Record<string, string> = {}) =>
      spawnSync(process.execPath, [...flags, '-e', probe], { cwd, env: { PATH: process.env.PATH ?? '', ...env }, encoding: 'utf8' }).stdout.trim()
    const put = (name: string, v: string) => writeFileSync(join(cwd, name), `AI_KEY_SECRET=${v}\n`)
    for (const [name, v] of Object.entries(files)) put(name, v)
    // Act / Assert
    expect(go()).toBe('C')
    writeFileSync(join(cwd, '.env'), '')
    expect(go()).toBe('B')
    writeFileSync(join(root, '.env'), '')
    expect(go()).toBe('A')
    put('.env', 'C')
    expect(go({ AI_KEY_SECRET: 'D' })).toBe('D')
  })

  it('TC-A-3017: the generator runs first in the dev command and not in the production start', () => {
    const pkg = JSON.parse(readFileSync(join(repo, 'apps/api/package.json'), 'utf8'))
    expect(dev).toContain('../../scripts/ai-dev-secret.mjs && node --watch')
    expect(pkg.scripts.start).not.toMatch(/env-file|dev-secret/)
  })

  it('TC-A-3014: the generated file is git-ignored', () => {
    const r = spawnSync('git', ['check-ignore', '-q', 'apps/api/.env.dev-secrets'], { cwd: repo })
    expect(r.status).toBe(0)
  })
})
