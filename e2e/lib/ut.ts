import { expect, type BrowserContext, type Page } from '@playwright/test'
import { accountButton, settingsWrites } from './i18n.ts'

/** Helpers of the ui-theme specs (`ut-*.spec.ts`, TC-E-18xx). */
export const THEME_KEY = 'investhesis.theme'
export const UNSAVED_KEY = 'investhesis.theme.unsaved'
export type Choice = 'Light' | 'Dark' | 'System'
export type Scheme = 'light' | 'dark'

export const storedTheme = (page: Page) => page.evaluate((k) => localStorage.getItem(k), THEME_KEY)
export const unsavedTheme = (page: Page) => page.evaluate((k) => localStorage.getItem(k), UNSAVED_KEY)

/** What `<html>` says now: the `.dark` class and the `color-scheme` it sets. */
export const htmlState = (page: Page) =>
  page.evaluate(() => ({ dark: document.documentElement.classList.contains('dark'), scheme: document.documentElement.style.colorScheme }))

/** Waits until the page shows `scheme` (class and color-scheme agree). */
export async function expectScheme(page: Page, scheme: Scheme) {
  await expect.poll(() => htmlState(page), { message: `the page shows ${scheme}` }).toEqual({ dark: scheme === 'dark', scheme })
}

/** Waits for the transition guard to leave, so a measurement sees settled colours. */
export const guardGone = (page: Page) => expect(page.locator('html')).not.toHaveClass(/theme-switching/)

/** Starts a context with values already in storage, once per tab (a reload or a later page keeps what the app wrote). */
export async function seedStorage(target: BrowserContext | Page, values: Record<string, string>) {
  await target.addInitScript((entries) => {
    try {
      if (sessionStorage.getItem('__ut_seeded')) return
      sessionStorage.setItem('__ut_seeded', '1')
      for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v)
    } catch {
      // storage blocked: the test then runs without it
    }
  }, values)
}
export const rememberTheme = (target: BrowserContext | Page, theme: string) => seedStorage(target, { [THEME_KEY]: theme })

export const themeMenuItem = (page: Page, name: string) => page.getByRole('menuitemradio', { name, exact: true })

/** Opens the account menu if it is closed and picks a theme the way an investor does; the menu stays open. */
export async function pickTheme(page: Page, choice: Choice | string, { close = false }: { close?: boolean } = {}) {
  const item = themeMenuItem(page, choice)
  if (!(await item.isVisible())) await accountButton(page).click()
  await item.click()
  await expect(item).toBeChecked()
  if (close) {
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toBeHidden()
  }
}

export const authThemeButton = (page: Page) => page.getByRole('button', { name: /^(Theme|ธีม): / })

/** The auth pages' icon menu button: opens, picks, and the menu closes. */
export async function pickThemeOnAuth(page: Page, choice: Choice | string) {
  await authThemeButton(page).click()
  await themeMenuItem(page, choice).click()
  await expect(page.getByRole('menu')).toBeHidden()
}

/** `PATCH /settings` bodies that carry a theme. */
export const themeWrites = (page: Page | BrowserContext) => {
  const writes = settingsWrites(page)
  return { get: () => writes.filter((w) => w.method === 'PATCH' && typeof w.body === 'object' && w.body !== null && 'theme' in (w.body as object)).map((w) => w.body) }
}

/**
 * Records, from before the page's own scripts, every animation frame's scheme of `<html>` and every change of its class.
 * `paintLog` then reads it back. A frame that painted light on a Dark page shows up as `dark: false`.
 */
export async function trackPaint(target: BrowserContext | Page) {
  await target.addInitScript(() => {
    const w = window as unknown as { __paint: { dark: boolean; scheme: string; root: number; bg: string }[]; __flips: boolean[] }
    w.__paint = []
    w.__flips = []
    // The init script can run before <html> exists, so everything below reads it lazily.
    const watch = () => {
      const root = document.documentElement
      if (!root) return false
      new MutationObserver(() => w.__flips.push(root.classList.contains('dark'))).observe(root, { attributes: true, attributeFilter: ['class'] })
      return true
    }
    if (!watch()) {
      const wait = new MutationObserver(() => watch() && wait.disconnect())
      wait.observe(document, { childList: true })
    }
    const frame = (n: number) => {
      const root = document.documentElement
      w.__paint.push({
        dark: !!root?.classList.contains('dark'),
        scheme: root?.style.colorScheme ?? '',
        root: document.getElementById('root')?.childElementCount ?? -1,
        bg: document.body ? getComputedStyle(document.body).backgroundColor : '',
      })
      if (n < 90) requestAnimationFrame(() => frame(n + 1))
    }
    requestAnimationFrame(() => frame(0))
  })
}
export const paintLog = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __paint: { dark: boolean; scheme: string; root: number; bg: string }[]; __flips: boolean[] }
    return { frames: w.__paint, flips: w.__flips }
  })

/** The computed colour of a theme token on the current page (a probe element, then removed). */
export const tokenColour = (page: Page, token: string) =>
  page.evaluate((t) => {
    const probe = document.createElement('div')
    probe.style.backgroundColor = `var(${t})`
    document.body.append(probe)
    const colour = getComputedStyle(probe).backgroundColor
    probe.remove()
    return colour
  }, token)

export const intersects = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5
