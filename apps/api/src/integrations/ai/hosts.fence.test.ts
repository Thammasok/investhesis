import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(import.meta.dirname, '../../../../..')
const HOSTS = ['api.anthropic.com', 'api.openai.com', 'generativelanguage.googleapis.com']

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(name)) out.push(p)
  }
  return out
}

describe('ai host fence', () => {
  it('TC-U-2939 the three provider hosts appear only under integrations/ai/ (and tests)', () => {
    const files = ['apps/api/src', 'apps/web/src', 'packages/domain/src'].flatMap((d) => walk(join(ROOT, d)))
    const offenders = files
      .map((f) => relative(ROOT, f))
      .filter((f) => !f.includes(`integrations${sep}ai${sep}`) && !/\.test\.tsx?$/.test(f))
      .filter((f) => HOSTS.some((h) => readFileSync(join(ROOT, f), 'utf8').includes(h)))
    expect(offenders).toEqual([])
  })

  it('TC-U-2939 only the ai folder calls fetch( in the API source', () => {
    const files = walk(join(ROOT, 'apps/api/src')).filter((f) => !/\.test\.ts$/.test(f) && !f.includes(`integrations${sep}ai${sep}`))
    const offenders = files.filter((f) => /\bfetch\(/.test(readFileSync(f, 'utf8'))).map((f) => relative(ROOT, f))
    expect(offenders).toEqual([])
  })
})
