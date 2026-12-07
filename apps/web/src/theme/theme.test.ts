import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getResolved, getTheme, initTheme, resolveTheme, setTheme, subscribe, THEME_STORAGE_KEY, type Theme } from './theme'

const html = document.documentElement

/** A controllable `matchMedia`: `set` flips the OS preference and tells the listeners. */
function mockMedia(initial: boolean) {
  let matches = initial
  const listeners = new Set<(e: MediaQueryListEvent) => void>()
  const mql = {
    get matches() {
      return matches
    },
    media: '(prefers-color-scheme: dark)',
    addEventListener: (_: string, l: (e: MediaQueryListEvent) => void) => listeners.add(l),
    removeEventListener: (_: string, l: (e: MediaQueryListEvent) => void) => listeners.delete(l),
  }
  vi.stubGlobal('matchMedia', () => mql)
  return {
    set(next: boolean) {
      matches = next
      for (const l of listeners) l({ matches: next } as MediaQueryListEvent)
    },
  }
}

const realMatchMedia = window.matchMedia
const realRaf = window.requestAnimationFrame

beforeEach(() => {
  localStorage.clear()
  html.className = ''
  html.style.colorScheme = ''
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.stubGlobal('matchMedia', realMatchMedia)
  vi.stubGlobal('requestAnimationFrame', realRaf)
})

describe('theme store', () => {
  it.each<[Theme, boolean, 'light' | 'dark']>([
    ['light', false, 'light'],
    ['light', true, 'light'],
    ['dark', false, 'dark'],
    ['dark', true, 'dark'],
    ['system', false, 'light'],
    ['system', true, 'dark'],
  ])('TC-U-1810 resolveTheme(%s, prefersDark %s) is %s', (theme, prefersDark, expected) => {
    expect(resolveTheme(theme, prefersDark)).toBe(expected)
  })

  it.each<[string | null, Theme]>([
    ['dark', 'dark'],
    ['light', 'light'],
    ['system', 'system'],
    ['Dark', 'system'],
    ['', 'system'],
    [null, 'system'],
    ['{}', 'system'],
  ])('TC-U-1811 initTheme with stored %j gives %s', (stored, expected) => {
    if (stored !== null) localStorage.setItem(THEME_STORAGE_KEY, stored)
    initTheme()
    expect(getTheme()).toBe(expected)
  })

  it('TC-U-1812 storage that throws never breaks the page', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => initTheme()).not.toThrow()
    expect(getTheme()).toBe('system')
    expect(() => setTheme('dark')).not.toThrow()
    expect(getTheme()).toBe('dark')
    expect(html.classList.contains('dark')).toBe(true)
  })

  it('TC-U-1813 applying a scheme sets the class and color-scheme', () => {
    initTheme()
    setTheme('dark')
    expect([html.classList.contains('dark'), html.style.colorScheme]).toEqual([true, 'dark'])
    setTheme('light')
    expect([html.classList.contains('dark'), html.style.colorScheme]).toEqual([false, 'light'])
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
  })

  it('TC-U-1814 a switch suppresses transitions for one frame', () => {
    initTheme()
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
    setTheme('dark')
    expect(html.classList.contains('theme-switching')).toBe(true)
    for (const cb of frames) cb(0)
    expect(html.classList.contains('theme-switching')).toBe(false)
  })

  it('TC-U-1815 System follows the OS; an explicit choice does not', () => {
    const media = mockMedia(false)
    initTheme()
    expect(getResolved()).toBe('light')
    media.set(true)
    expect(getResolved()).toBe('dark')
    setTheme('light')
    media.set(false)
    media.set(true)
    expect(getResolved()).toBe('light')
    expect(html.classList.contains('dark')).toBe(false)
  })

  it('TC-U-1816 another tab is applied, an invalid or unrelated change ignored', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light')
    initTheme()
    const send = (key: string, newValue: string) => window.dispatchEvent(new StorageEvent('storage', { key, newValue }))
    send(THEME_STORAGE_KEY, 'dark')
    expect(getTheme()).toBe('dark')
    send(THEME_STORAGE_KEY, 'sepia')
    expect(getTheme()).toBe('dark')
    send('investhesis.language', 'th')
    expect(getTheme()).toBe('dark')
    expect(html.classList.contains('dark')).toBe(true)
  })

  it('TC-U-1817 subscribers are told once per real change', () => {
    mockMedia(true)
    localStorage.setItem(THEME_STORAGE_KEY, 'light')
    initTheme()
    const listener = vi.fn()
    const off = subscribe(listener)
    setTheme('dark')
    setTheme('dark')
    setTheme('system')
    off()
    setTheme('light')
    expect(listener).toHaveBeenCalledTimes(2)
  })
})
