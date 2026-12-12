import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const WEB = join(import.meta.dirname, '../../../..')
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })

// Nothing in the app reaches the editor until the note form (T-005) does, so the build is of the one dynamic import the
// form will make: a probe module that calls `loadNoteEditor`, built with the app's own Vite config.
describe('TC-U-2818 the production build keeps Tiptap in one lazy note-editor chunk', () => {
  let out = ''
  beforeAll(async () => {
    out = mkdtempSync(join(tmpdir(), 'investhesis-note-editor-build-'))
    const probe = join(out, 'probe.ts')
    writeFileSync(probe, `import { loadNoteEditor } from ${JSON.stringify(join(WEB, 'src/features/notes/editor/load-editor.ts'))}\nexport const probe = () => loadNoteEditor()\n`)
    await build({
      root: WEB,
      logLevel: 'silent',
      mode: 'production',
      build: { outDir: join(out, 'dist'), emptyOutDir: true, sourcemap: false, minify: true, lib: { entry: probe, formats: ['es'], fileName: 'probe' } },
    })
  }, 180_000)
  afterAll(() => rmSync(out, { recursive: true, force: true }))

  const js = () => walk(join(out, 'dist')).filter((f) => f.endsWith('.js'))

  it('TC-U-2818 only a note-editor chunk holds ProseMirror, and the entry stays free of it', () => {
    const holders = js().filter((f) => /ProseMirror/.test(readFileSync(f, 'utf8'))).map((f) => f.split('/').pop()!)
    expect(holders).toHaveLength(1)
    expect(holders[0]).toMatch(/^note-editor-.*\.js$/)
    const entry = js().find((f) => f.endsWith('/probe.js'))!
    expect(/ProseMirror|tiptap/i.test(readFileSync(entry, 'utf8'))).toBe(false)
    const size = gzipSync(readFileSync(join(out, 'dist', holders[0]!))).length
    console.log(`TC-U-2818 note-editor chunk ${size} B gzip`)
  })
})

// The entry chunk's gzipped size at the start of stock notes T-005 (commit cb9fd0e, same command), before the editor was
// reachable from the app. The slice may grow it by 2 KB (NFR-002); the absolute 135,000 B budget is TC-C-1142 / TC-C-1341.
const BASELINE_ENTRY_GZIP = 134_929

describe('TC-C-2895 the production build of the app reaches the editor only through its own chunk', () => {
  let out = ''
  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), 'investhesis-notes-build-'))
    const run = spawnSync('pnpm', ['exec', 'vite', 'build', '--outDir', out, '--emptyOutDir', '--sourcemap', 'false', '--manifest'], { cwd: WEB, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } })
    if (run.status !== 0) throw new Error(`vite build failed:\n${run.stdout}\n${run.stderr}`)
  }, 180_000)
  afterAll(() => rmSync(out, { recursive: true, force: true }))

  type Entry = { file: string; isEntry?: boolean; imports?: string[]; dynamicImports?: string[] }
  const manifest = () => JSON.parse(readFileSync(join(out, '.vite/manifest.json'), 'utf8')) as Record<string, Entry>

  it('TC-C-2895 ProseMirror is only in the note-editor chunk, which no chunk imports statically', () => {
    const holders = walk(out).filter((f) => f.endsWith('.js') && /ProseMirror/.test(readFileSync(f, 'utf8'))).map((f) => f.split('/').pop()!)
    expect(holders).toHaveLength(1)
    expect(holders[0]).toMatch(/^note-editor-.*\.js$/)
    const all = manifest()
    const editorKey = Object.keys(all).find((k) => all[k]!.file === `assets/${holders[0]}`)!
    expect(Object.values(all).filter((v) => v.imports?.includes(editorKey)).map((v) => v.file)).toEqual([])
    expect(Object.values(all).some((v) => v.dynamicImports?.includes(editorKey))).toBe(true)
  })

  it('TC-C-2895 the entry chunk grows by at most 2 KB gzip and holds no editor code', () => {
    const entry = Object.values(manifest()).find((v) => v.isEntry)!
    const text = readFileSync(join(out, entry.file), 'utf8')
    const size = gzipSync(text).length
    console.log(`TC-C-2895 entry ${size} B gzip, pre-slice ${BASELINE_ENTRY_GZIP} B, bound ${BASELINE_ENTRY_GZIP + 2048} B`)
    expect(size).toBeLessThanOrEqual(BASELINE_ENTRY_GZIP + 2048)
    expect(/ProseMirror|tiptap/i.test(text)).toBe(false)
  })
})
