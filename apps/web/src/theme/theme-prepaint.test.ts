import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initTheme, resolveTheme, THEME_STORAGE_KEY } from './theme'

// TC-U-1818: the classic script in index.html cannot import, so it repeats the key and the three values.
const page = readFileSync(join(__dirname, '../../index.html'), 'utf8')
const script = /<script>([\s\S]*?)<\/script>/.exec(page)?.[1] ?? ''
const html = document.documentElement
const realMatchMedia = window.matchMedia

const state = () => ({ dark: html.classList.contains('dark'), scheme: html.style.colorScheme })
const reset = () => {
  html.className = ''
  html.style.colorScheme = ''
}
const media = (prefersDark: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: prefersDark, addEventListener() {}, removeEventListener() {} }))

beforeEach(() => {
  localStorage.clear()
  reset()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.stubGlobal('matchMedia', realMatchMedia)
})

describe('TC-U-1818 the pre-paint script matches the module', () => {
  it('is an inline classic script that uses the storage key', () => {
    expect(script).not.toBe('')
    expect(script).toContain(THEME_STORAGE_KEY)
    expect(/<script[^>]*type="module"[^>]*>[\s\S]*?<\/script>/.test(page)).toBe(true)
  })

  it.each<[string | null, boolean]>([
    ['light', false], ['light', true], ['dark', false], ['dark', true], ['system', false], ['system', true], ['sepia', true], [null, true], [null, false],
  ])('stored %j, OS dark %s: same class and color-scheme as theme.ts', (stored, prefersDark) => {
    media(prefersDark)
    if (stored !== null) localStorage.setItem(THEME_STORAGE_KEY, stored)

    new Function(script)()
    const fromScript = state()
    reset()
    initTheme()

    expect(state()).toEqual(fromScript)
    const choice = stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system'
    expect(fromScript.dark).toBe(resolveTheme(choice, prefersDark) === 'dark')
  })

  it('with storage that throws it matches theme.ts and does not throw', () => {
    media(true)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => new Function(script)()).not.toThrow()
    const fromScript = state()
    reset()
    initTheme()
    expect(state()).toEqual(fromScript)
    expect(fromScript.dark).toBe(true)
  })
})
