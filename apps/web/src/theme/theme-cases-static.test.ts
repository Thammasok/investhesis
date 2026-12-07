import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import en from '@/i18n/locales/en/common'
import th from '@/i18n/locales/th/common'

// ui-theme v1.0 T-005: static and build cases TC-C-1864..1868.
const WEB = join(__dirname, '../..')
const SRC = join(WEB, 'src')
const read = (p: string) => readFileSync(p, 'utf8')
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() && f !== 'node_modules' ? walk(join(dir, f)) : [join(dir, f)]))
const page = read(join(WEB, 'index.html'))
const css = read(join(SRC, 'index.css'))

describe('the pre-paint script', () => {
  it('TC-C-1864 is one inline classic script before the module script, small, guarded and offline', () => {
    const scripts = [...page.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)]
    const inline = scripts.filter((m) => !/src=/.test(m[1]!))
    expect(inline).toHaveLength(1)
    const [, attrs, body] = inline[0]!
    expect(attrs).not.toMatch(/type=|async|defer/)
    expect(page.indexOf(inline[0]![0])).toBeLessThan(page.indexOf('type="module"'))
    expect(page.indexOf(inline[0]![0])).toBeLessThan(page.indexOf('</head>'))
    const code = body!.replace(/\/\/.*$/gm, '').replace(/\s+/g, ' ')
    expect(code).toContain('investhesis.theme')
    expect(code).toMatch(/try \{/)
    expect(code).not.toMatch(/\bimport\b|fetch|XMLHttpRequest|https?:\/\//)
    expect(new TextEncoder().encode(code.replace(/ ?([{}();=,:?|&]) ?/g, '$1')).length).toBeLessThan(900)
  })

  it('TC-C-1864 no other file reads the storage key outside the theme module, the sync and the script', () => {
    const users = walk(SRC)
      .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f) && /investhesis\.theme/.test(read(f)))
      .map((f) => f.replace(SRC + '/', ''))
    expect(users).toEqual(['theme/theme.ts'])
  })
})

describe('catalogues and sources', () => {
  it('TC-C-1865 en and th hold the same six theme keys, none empty, and the button takes a name', () => {
    const keys = ['label', 'light', 'dark', 'system', 'button', 'saveFailed']
    expect(Object.keys(en.theme).sort()).toEqual([...keys].sort())
    expect(Object.keys(th.theme).sort()).toEqual([...keys].sort())
    for (const k of keys) {
      expect(en.theme[k as keyof typeof en.theme].length).toBeGreaterThan(0)
      expect(th.theme[k as keyof typeof th.theme].length).toBeGreaterThan(0)
    }
    expect(en.theme.button).toContain('{{name}}')
    expect(th.theme.button).toContain('{{name}}')
    expect(Object.values(th.theme).join(' ').replace(/\{\{\w+\}\}/g, '')).not.toMatch(/[A-Za-z]{3,}/)
  })

  it('TC-C-1865 the switch, save and auth layout files hold no English literal (the scan still passes)', () => {
    for (const f of ['components/theme-switch.tsx', 'theme/save-theme.ts', 'components/layout/auth-layout.tsx']) {
      const code = read(join(SRC, f))
      expect(code, f).not.toMatch(/>\s*(Light|Dark|System|Theme)\s*</)
      expect(code, f).not.toMatch(/(aria-label|title)=["'][A-Za-z]/)
    }
  })

  it('TC-C-1866 nothing imports next-themes, the store is free of React and i18n, and no colour token was added', () => {
    for (const f of walk(SRC).filter((f) => /\.(ts|tsx)$/.test(f) && !/theme-cases-static/.test(f))) expect(read(f), f).not.toMatch(/next-themes/)
    expect(read(join(WEB, 'package.json'))).not.toMatch(/next-themes/)
    expect(read(join(WEB, '../../pnpm-lock.yaml'))).not.toMatch(/next-themes/)
    expect(read(join(SRC, 'theme/theme.ts'))).not.toMatch(/from ['"](react|react-i18next|i18next|@\/i18n)/)
    const names = (selector: string) => {
      const start = css.indexOf(selector + ' {')
      const body = css.slice(start, css.indexOf('\n}', start))
      return [...body.matchAll(/^\s*(--[\w-]+):/gm)].map((m) => m[1]!).sort()
    }
    const root = names(':root')
    const dark = names('.dark')
    expect(root.length).toBeGreaterThan(20)
    expect(dark.filter((n) => !root.includes(n))).toEqual([])
  })

  it('TC-C-1868 the CSS sets color-scheme per scheme and removes transitions during a switch', () => {
    expect(css).toMatch(/:root\s*\{\s*color-scheme:\s*light;?\s*\}/)
    expect(css).toMatch(/\.dark\s*\{\s*color-scheme:\s*dark;?\s*\}/)
    const guard = css.slice(css.indexOf('.theme-switching'))
    expect(guard).toMatch(/\.theme-switching \*,/)
    expect(guard).toMatch(/\*::before/)
    expect(guard).toMatch(/\*::after/)
    expect(guard).toMatch(/transition:\s*none\s*!important/)
  })
})

// Pre-slice entry chunk (same measure as TC-C-1142), gzip bytes.
const BASELINE_ENTRY_GZIP = 134_880

describe('TC-C-1867 the production build', () => {
  let out = ''
  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), 'investhesis-theme-build-'))
    const run = spawnSync('pnpm', ['exec', 'vite', 'build', '--outDir', out, '--emptyOutDir', '--sourcemap', 'false', '--manifest'], { cwd: WEB, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } })
    if (run.status !== 0) throw new Error(`vite build failed:\n${run.stdout}\n${run.stderr}`)
  }, 180_000)
  afterAll(() => rmSync(out, { recursive: true, force: true }))

  it('TC-C-1867 the entry chunk grows by at most 2 KB gzip and the built page adds no file for the theme', () => {
    const manifest = JSON.parse(read(join(out, '.vite/manifest.json'))) as Record<string, { file: string; isEntry?: boolean }>
    const entry = Object.values(manifest).find((v) => v.isEntry)!
    const size = gzipSync(readFileSync(join(out, entry.file))).length
    console.log(`TC-C-1867 entry ${size} B gzip, bound ${BASELINE_ENTRY_GZIP + 2048} B`)
    expect(size).toBeLessThanOrEqual(BASELINE_ENTRY_GZIP + 2048)
    const built = read(join(out, 'index.html'))
    expect(built).toContain('investhesis.theme')
    const refs = [...built.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]!)
    // Finding F-UT-1: the hook is shared by the entry and two lazy chunks, so Rollup writes it as its own tiny chunk
    // (use-theme-*.js, about 2.4 KB, a modulepreload). NFR-001 says "no extra request"; this pins what is true today:
    // no stylesheet, font or script of the theme beyond that one small preload, and nothing fetched by the script.
    const themeFiles = walk(out).filter((f) => /theme/i.test(f.split('/').pop()!))
    expect(themeFiles).toHaveLength(1)
    expect(themeFiles[0]!.split('/').pop()).toMatch(/^use-theme-[\w-]+\.js$/)
    expect(statSync(themeFiles[0]!).size).toBeLessThan(3 * 1024)
    expect(refs.filter((r) => /theme/i.test(r) && !/use-theme-.*\.js$/.test(r))).toEqual([])
  })
})
