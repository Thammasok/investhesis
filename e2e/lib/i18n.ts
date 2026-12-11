import { expect, type BrowserContext, type Page } from '@playwright/test'
import common from '../../apps/web/src/i18n/locales/th/common.ts'
import { recordRequests } from './kit.ts'
import { apiAs, newUser, settled, type TestUser } from './sl.ts'

/** Thai catalogue entries the specs read (the catalogue is a plain `as const` module, no browser needed). */
export const TH = { common }

export const LANGUAGE_KEY = 'investhesis.language'
export type Lng = 'en' | 'th'

export const ACCOUNT_MENU = /^(Account menu|เมนูบัญชี)$/
export const accountButton = (page: Page) => page.getByRole('button', { name: ACCOUNT_MENU })

/** `PATCH /settings` requests seen on the API origin, with the parsed body. */
export function settingsWrites(page: Page | BrowserContext) {
  const seen: { method: string; body: unknown }[] = []
  page.on('request', (r) => {
    if (r.url().includes('/api/settings') && r.method() !== 'GET') seen.push({ method: r.method(), body: r.postDataJSON() })
  })
  return seen
}

export { recordRequests }

/** Every request of the page that is not a script, style, font, image or document of the web origin itself. */
export const apiCalls = (requests: { url(): string; method(): string }[]) =>
  requests.filter((r) => r.url().includes('/api/')).map((r) => `${r.method()} ${new URL(r.url()).pathname.replace(/^\/api/, '')}`)

/** Starts a context in `lng` before any page script runs, as a browser that remembers its choice would. */
export async function rememberLanguage(context: BrowserContext, lng: Lng) {
  await context.addInitScript(([key, value]) => {
    try {
      localStorage.setItem(key as string, value as string)
    } catch {
      // storage blocked: the test then runs on the browser's own language
    }
  }, [LANGUAGE_KEY, lng])
}

export const storedLanguage = (page: Page) => page.evaluate((key) => localStorage.getItem(key), LANGUAGE_KEY)

/** Opens the account menu and picks a language, the way an investor does. */
export async function pickLanguage(page: Page, name: 'English' | 'ไทย') {
  await accountButton(page).click()
  await page.getByRole('menuitemradio', { name }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', name === 'ไทย' ? 'th' : 'en')
}

/** The auth page toggle. */
export async function pressToggle(page: Page, name: 'English' | 'ไทย') {
  await page.getByRole('radiogroup', { name: /^(Language|ภาษา)$/ }).getByRole('radio', { name }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', name === 'ไทย' ? 'th' : 'en')
}

/**
 * Re-words the page in Thai in place, through the app's own i18next instance (the dev server serves the
 * module the app already loaded), so dialogs, errors and menus stay open. No request and no save: this is the
 * state-walker's way to see a state the English helpers built, in Thai.
 */
export async function switchInPlace(page: Page, lng: Lng = 'th') {
  await page.evaluate(async (to) => {
    const url = '/src/i18n/i18n.ts'
    const mod = (await import(/* @vite-ignore */ url)) as { i18n: { changeLanguage(l: string): Promise<unknown> } }
    await mod.i18n.changeLanguage(to)
    document.documentElement.lang = to
  }, lng)
  await expect(page.locator('html')).toHaveAttribute('lang', lng)
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
}

/** A fresh user whose saved account language is `lng`. */
export async function userWithLanguage(lng: Lng | null, prefix = 'e2e-i18n'): Promise<{ user: TestUser; api: Awaited<ReturnType<typeof apiAs>> }> {
  const user = await newUser(prefix)
  const api = await apiAs(user)
  if (lng) await api.saveSettings({ language: lng })
  return { user, api }
}

export const accountLanguage = async (api: Awaited<ReturnType<typeof apiAs>>) => ((await api.settings()) as { language?: string | null }).language ?? null

export type Leak = { where: string; text: string }

/** Latin words of 3+ letters in visible text and in aria-label, title, placeholder and alt, minus the allowed words. */
export async function englishLeaks(page: Page, allowed: (string | RegExp)[] = []): Promise<Leak[]> {
  // Product, code and file-format words, names of other products or people and a key name that the approved Thai wording keeps in Latin.
  const base = ['Investhesis', 'English', 'USD', 'THB', 'CSV', 'XLSX', 'JSON', 'SET', 'NASDAQ', 'NYSE', 'GICS', 'AMEX', 'mai', 'Excel', 'Peter', 'Lynch', 'Moat', 'Enter', 'Yahoo', '.csv', '.xlsx']
  // Whole phrases first (longest first), so a short allowed word cannot eat part of a longer allowed phrase.
  const words = [...base, ...allowed.filter((a): a is string => typeof a === 'string')].sort((x, y) => y.length - x.length)
  // An email address (the signed-in user's, a placeholder) is data, not UI text.
  const patterns = [/[\w.+-]+@[\w.-]+/, ...allowed.filter((a): a is RegExp => a instanceof RegExp)].map((r) => ({ source: r.source, flags: r.flags }))
  return page.evaluate(
    ({ words, patterns }) => {
      const regexes = patterns.map((p) => new RegExp(p.source, p.flags.includes('g') ? p.flags : `${p.flags}g`))
      const out: { where: string; text: string }[] = []
      const check = (where: string, text: string | null) => {
        if (!text) return
        let rest = text
        for (const w of words) rest = rest.split(w).join(' ')
        for (const r of regexes) rest = rest.replace(r, ' ')
        if (/[A-Za-z]{3,}/.test(rest)) out.push({ where, text: text.trim().slice(0, 120) })
      }
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.nodeType === Node.TEXT_NODE) {
          const parent = (node as Text).parentElement
          if (parent && !['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(parent.tagName)) check(`<${parent.tagName.toLowerCase()}>`, node.textContent)
        } else {
          const el = node as Element
          for (const attr of ['aria-label', 'title', 'placeholder', 'alt']) check(`${el.tagName.toLowerCase()}[${attr}]`, el.getAttribute(attr))
        }
      }
      return out
    },
    { words, patterns },
  )
}

export async function expectNoEnglish(page: Page, screen: string, allowed: (string | RegExp)[] = []) {
  await settled(page)
  const leaks = await englishLeaks(page, allowed)
  expect(leaks.map((l) => `${screen} ${l.where}: ${l.text}`)).toEqual([])
}

/** The text of the page body with whitespace folded, for "is this page Thai" checks. */
export const hasThai = (text: string) => /[฀-๿]/.test(text)

/** Median and p95 of a list of numbers. */
export function percentile(xs: number[], p: number): number {
  const sorted = [...xs].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] as number
}
