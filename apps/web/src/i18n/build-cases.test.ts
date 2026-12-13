import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { resources } from '@/i18n/i18n'

// TC-C-1041 and TC-C-1042 (i18n v2.0 T-008): what a production build ships. The build goes to a temp folder,
// so the tests neither need nor touch apps/web/dist.
const WEB = join(import.meta.dirname, '..', '..')
let out = ''

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })

beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), 'investhesis-build-'))
  const run = spawnSync('pnpm', ['exec', 'vite', 'build', '--outDir', out, '--emptyOutDir', '--sourcemap', 'false'], { cwd: WEB, encoding: 'utf8' })
  if (run.status !== 0) throw new Error(`vite build failed:\n${run.stdout}\n${run.stderr}`)
}, 180_000)
afterAll(() => rmSync(out, { recursive: true, force: true }))

describe('size', () => {
  it('TC-C-1041 the catalogues add at most 72 kB gzipped (raised from 60 for the stock notes text, owner decision 2026-12-12), each Thai font file is at most 60 kB and only the Thai subset is emitted', () => {
    let catalogues = 0
    for (const bundle of Object.values(resources)) for (const c of Object.values(bundle)) catalogues += gzipSync(JSON.stringify(c)).length
    const files = walk(out)
    const thai = files.filter((f) => /noto-sans-thai/.test(f))
    const entry = files.filter((f) => /assets\/(index|i18n|i18nInstance)-.*\.js$/.test(f)).reduce((n, f) => n + gzipSync(readFileSync(f)).length, 0)
    const sizes = thai.map((f) => `${f.split('/').pop()} ${(statSync(f).size / 1024).toFixed(1)} kB`)
    console.log(`TC-C-1041 catalogues ${(catalogues / 1024).toFixed(1)} kB gzipped; entry + i18n chunks ${(entry / 1024).toFixed(1)} kB gzipped; Thai fonts: ${sizes.join(', ')}`)

    expect(catalogues).toBeLessThanOrEqual(72 * 1024)
    expect(thai).toHaveLength(1)
    expect(thai[0]).toMatch(/noto-sans-thai-thai-wght-normal-.*\.woff2$/)
    expect(statSync(thai[0] as string).size).toBeLessThanOrEqual(60 * 1024)
  })
})

describe('network and privacy', () => {
  const HOSTS = ['www.w3.org', 'react.dev', 'reactrouter.com', 'react.i18next.com', 'tailwindcss.com', 'json-schema.org', 'github.com', 'localhost', '127.0.0.1', 'probe.invalid', 'reactjs.org', 'developer.mozilla.org', 'bugs.webkit.org', 'reactflow.dev', 'redux.js.org', 'redux-toolkit.js.org', 'bit.ly', 'prosemirror.net', 'platform.claude.com', 'platform.openai.com', 'aistudio.google.com']
  // The documentation hosts above appear only in library error messages and comments; none is ever requested.
  // reactflow.dev is the href of React Flow's attribution link in the lazy graph chunk (value-chains v1.1 OQ-104): a link, never fetched.
  // prosemirror.net is the documentation link in a ProseMirror error message, in the lazy note-editor chunk (stock notes T-005): text, never requested.
  // platform.claude.com, platform.openai.com and aistudio.google.com are the key-page links of the AI providers (ai-providers v1.0, lazy settings chunk): hrefs the investor opens in a new tab, never fetched by the app.
  // redux.js.org, redux-toolkit.js.org and bit.ly are error-message constants of Redux, which Recharts uses, in the lazy ring chunk (portfolios v1.2): text, never requested.
  const FORBIDDEN = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.', 'unpkg.com', 'jsdelivr', 'cloudflare', 'translat', 'crowdin', 'lokalise', 'googleapis']

  it('TC-C-1042 the build holds no URL to a font host, a CDN or a translation service; every URL is a known library constant or the local origin', () => {
    const urls = new Set<string>()
    for (const file of walk(out).filter((f) => /\.(js|css|html)$/.test(f)))
      for (const m of readFileSync(file, 'utf8').matchAll(/https?:\/\/[^\s"'`)<>\\]+/g)) urls.add(m[0])
    const hosts = [...urls].map((u) => /^https?:\/\/([^/:?#]*)/.exec(u)?.[1] ?? '').filter((h) => /^[a-z0-9.-]+$/i.test(h))

    expect(urls.size).toBeGreaterThan(0)
    for (const host of hosts) for (const bad of FORBIDDEN) expect(host, bad).not.toContain(bad)
    expect(hosts.filter((h) => !HOSTS.includes(h))).toEqual([])
  })

  it('TC-C-1042 the @font-face src is a relative asset URL', () => {
    const css = walk(out).filter((f) => f.endsWith('.css')).map((f) => readFileSync(f, 'utf8')).join('\n')
    const srcs = [...css.matchAll(/@font-face\{[^}]*\}/g)].flatMap((m) => [...m[0].matchAll(/url\(([^)]+)\)/g)].map((u) => u[1] as string))

    expect(srcs.length).toBeGreaterThan(0)
    for (const src of srcs) expect(src.replace(/["']/g, '')).toMatch(/^\/assets\/[\w.-]+\.woff2$/)
    expect(srcs.some((s) => /noto-sans-thai/.test(s))).toBe(true)
  })

  it('TC-C-1042 no i18n or analytics package is a dependency and the i18n code makes no network call', () => {
    const pkg = JSON.parse(readFileSync(join(WEB, 'package.json'), 'utf8')) as { dependencies: Record<string, string>; devDependencies?: Record<string, string> }
    const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
    for (const bad of ['i18next-http-backend', 'i18next-browser-languagedetector', 'i18next-chained-backend', '@sentry/browser', 'posthog-js', 'react-ga', 'mixpanel-browser'])
      expect(names, bad).not.toContain(bad)
    const files = [join(WEB, 'src/main.tsx'), ...walk(join(WEB, 'src/i18n')).filter((f) => /\.tsx?$/.test(f) && !/\.test\.|\.fixture\./.test(f))]
    for (const file of files) expect(readFileSync(file, 'utf8'), file).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|sendBeacon/)
  })
})
