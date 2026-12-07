import { expect, test } from '@playwright/test'
import { newUser, openSignedIn, settled } from './lib/sl.ts'
import { expectScheme, paintLog, rememberTheme, trackPaint, THEME_KEY } from './lib/ut.ts'

// ui-theme v1.0 T-005: no flash on load (TC-E-1850, 1851, 1865, 1871). A wrong locator should fail in seconds.
test.use({ locale: 'en-US', actionTimeout: 15_000 })

/** Every frame sampled from the first one is dark, and the class never flipped back to light. */
async function expectAllDark(page: import('@playwright/test').Page, what: string) {
  await page.waitForFunction(() => (window as unknown as { __paint?: unknown[] }).__paint!.length >= 20)
  const { frames, flips } = await paintLog(page)
  expect(frames.length, `${what}: frames sampled`).toBeGreaterThanOrEqual(20)
  expect(frames.filter((f) => !f.dark || f.scheme !== 'dark').length, `${what}: light frames`).toBe(0)
  expect(flips.filter((d) => !d), `${what}: class flipped to light`).toEqual([])
  // Before the stylesheet arrives the body is transparent (the canvas is already dark through color-scheme); that is not a light frame.
  const backgrounds = new Set(frames.map((f) => f.bg).filter((bg) => bg && bg !== 'rgba(0, 0, 0, 0)'))
  expect(backgrounds.size, `${what}: body background is one colour`).toBe(1)
}

test.describe('no flash with a stored Dark', () => {
  test('TC-E-1850: cold load and reload of /stocks, and the not-found page, never paint a light frame', async ({ page }) => {
    const user = await newUser('e2e-ut-paint')
    await rememberTheme(page, 'dark')
    await trackPaint(page)

    await openSignedIn(page, user, '/stocks')
    await settled(page)
    await expectAllDark(page, 'cold /stocks')
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')

    await page.reload()
    await expectAllDark(page, 'reload /stocks')

    await page.goto('/nope')
    await expectAllDark(page, '/nope')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  })

  test('TC-E-1851: the sign-in page paints dark for System with a dark OS and for a stored Dark, and light for nothing on a light OS', async ({ browser }) => {
    const cases = [
      { name: 'dark OS, nothing stored', colorScheme: 'dark' as const, stored: null, dark: true },
      { name: 'light OS, stored Dark', colorScheme: 'light' as const, stored: 'dark', dark: true },
      { name: 'light OS, nothing stored', colorScheme: 'light' as const, stored: null, dark: false },
    ]
    for (const c of cases) {
      const context = await browser.newContext({ locale: 'en-US', colorScheme: c.colorScheme })
      try {
        const page = await context.newPage()
        if (c.stored) await rememberTheme(context, c.stored)
        await trackPaint(context)
        for (const visit of ['load', 'reload'] as const) {
          if (visit === 'load') await page.goto('/auth/sign-in')
          else await page.reload()
          await page.waitForFunction(() => (window as unknown as { __paint?: unknown[] }).__paint!.length >= 20)
          const { frames, flips } = await paintLog(page)
          expect(frames.filter((f) => f.dark !== c.dark).length, `${c.name} ${visit}: frames of the other scheme`).toBe(0)
          expect(flips.filter((d) => d !== c.dark), `${c.name} ${visit}: flips`).toEqual([])
        }
      } finally {
        await context.close()
      }
    }
  })
})

test.describe('robustness of the first paint', () => {
  test('TC-E-1865: storage that throws for the theme key, or an invalid stored value, falls back to System and never breaks the page', async ({ browser }) => {
    const errors: string[] = []
    const blocked = await browser.newContext({ locale: 'en-US', colorScheme: 'light' })
    try {
      await blocked.addInitScript((key) => {
        const get = Storage.prototype.getItem
        const set = Storage.prototype.setItem
        Storage.prototype.getItem = function (k: string) {
          if (k === key) throw new Error('blocked')
          return get.call(this, k)
        }
        Storage.prototype.setItem = function (k: string, v: string) {
          if (k === key) throw new Error('blocked')
          return set.call(this, k, v)
        }
      }, THEME_KEY)
      const page = await blocked.newPage()
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      await page.goto('/auth/sign-in')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectScheme(page, 'light')
      await page.getByRole('button', { name: /^Theme: / }).click()
      await page.getByRole('menuitemradio', { name: 'Dark' }).click()
      await expectScheme(page, 'dark')
      await page.reload()
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectScheme(page, 'light')

      const user = await newUser('e2e-ut-blocked')
      await openSignedIn(page, user, '/stocks')
      await expect(page.getByRole('heading', { level: 1, name: 'Stocks' })).toBeVisible()
    } finally {
      await blocked.close()
    }
    const invalid = await browser.newContext({ locale: 'en-US', colorScheme: 'light' })
    try {
      await rememberTheme(invalid, 'sepia')
      const page = await invalid.newPage()
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto('/auth/sign-in')
      await expectScheme(page, 'light')
      await page.getByRole('button', { name: /^Theme: / }).click()
      await page.getByRole('menuitemradio', { name: 'Dark' }).click()
      await expectScheme(page, 'dark')
      expect(await page.evaluate((k) => localStorage.getItem(k), THEME_KEY)).toBe('dark')
    } finally {
      await invalid.close()
    }
    expect(errors.filter((e) => !/Failed to load resource/.test(e)), 'no page error').toEqual([])
  })

  test('TC-E-1871: with the app bundle held back, every frame before React runs is already dark', async ({ page }) => {
    const user = await newUser('e2e-ut-delay')
    await rememberTheme(page, 'dark')
    await trackPaint(page)
    let release!: () => void
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route(/\/src\/main\.tsx/, async (route) => {
      await held
      await route.continue()
    })
    void page.goto('/stocks', { waitUntil: 'commit' }).catch(() => {})
    await page.waitForFunction(() => ((window as unknown as { __paint?: unknown[] }).__paint?.length ?? 0) >= 15)
    const before = await paintLog(page)
    release()
    await openSignedIn(page, user, '/stocks').catch(() => {})

    expect(before.frames.length).toBeGreaterThanOrEqual(15)
    expect(before.frames.every((f) => f.root === 0), 'React had not rendered yet').toBe(true)
    expect(before.frames.filter((f) => !f.dark || f.scheme !== 'dark')).toEqual([])
    await page.unroute(/\/src\/main\.tsx/)
  })
})
