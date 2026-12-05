import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { CRITICALITIES, SEGMENTS } from '@investhesis/domain'
import { describe, expect, it } from 'vitest'
import { resources } from '@/i18n/i18n'

const SRC = join(import.meta.dirname, '../..')
const FOLDER = join(SRC, 'features/relations')
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]))
const sources = (dir: string) => walk(dir).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f))
const text = (f: string) => readFileSync(f, 'utf8')

type Node = { [key: string]: Node | string }
const keysOf = (node: Node, prefix = ''): string[] => Object.entries(node).flatMap(([k, v]) => (typeof v === 'string' ? [`${prefix}${k}`] : keysOf(v, `${prefix}${k}.`)))

describe('static checks of the relations code', () => {
  it('TC-C-1534 the catalogues have the same keys, and labels exist for every canonical key', () => {
    const en = resources.en.relations as unknown as Node
    const th = resources.th.relations as unknown as Node
    const strip = (k: string) => k.replace(/_(one|other)$/, '')
    expect(new Set(keysOf(th).map(strip))).toEqual(new Set(keysOf(en).map(strip)))
    for (const catalogue of [en, th]) {
      for (const c of CRITICALITIES) expect((catalogue.criticality as Node)[c], `criticality.${c}`).toBeTruthy()
      for (const s of SEGMENTS) expect((catalogue.segment as Node)[s], `segment.${s}`).toBeTruthy()
      for (const k of ['supplier', 'customer', 'competitor', 'tier2']) expect((catalogue.role as Node)[k], `role.${k}`).toBeTruthy()
    }
  })

  it('TC-C-1536 the relations folder makes no network call of its own, writes no storage and builds no HTML', () => {
    const banned = [/\bfetch\s*\(/, /XMLHttpRequest/, /sendBeacon/, /WebSocket/, /EventSource/, /\bnew Image\b/, /dangerouslySetInnerHTML/, /innerHTML/, /markdown/i, /(?:local|session)Storage/, /\bconsole\.(log|info|debug)\b/]
    const hits = sources(FOLDER).flatMap((f) => banned.filter((re) => re.test(text(f))).map((re) => `${relative(SRC, f)} ${re}`))
    expect(hits).toEqual([])
    const urls = sources(FOLDER).flatMap((f) => [...text(f).matchAll(/https?:\/\/[^\s'"`)]+/g)].map((m) => `${relative(SRC, f)} ${m[0]}`))
    expect(urls).toEqual([])
    // Reads go through the api client the stock page loader binds (stocks-data.ts); the actions through the route action.
    const direct = sources(FOLDER).filter((f) => /\bapi\.(get|post|patch|put|delete)\b/.test(text(f))).map((f) => relative(FOLDER, f))
    expect(direct).toEqual(['relations-actions.ts'])
  })
})
