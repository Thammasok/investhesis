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
