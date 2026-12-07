import { expect, test } from '@playwright/test'
import { applyScheme } from './lib/hc.ts'
import { accountButton, apiCalls, recordRequests, switchInPlace, userWithLanguage } from './lib/i18n.ts'
import { apiAs, newUser, openSignedIn, settled, toast, us } from './lib/sl.ts'
import { fillSignIn, PASSWORD } from './lib/kit.ts'
import { authThemeButton, expectScheme, guardGone, htmlState, pickTheme, pickThemeOnAuth, rememberTheme, storedTheme, themeMenuItem, themeWrites, trackPaint, unsavedTheme } from './lib/ut.ts'

// ui-theme v1.0 T-005: switching and saving (TC-E-1852, 1853, 1856, 1857, 1863, 1869, 1870). A wrong locator should fail in seconds.
test.use({ locale: 'en-US', colorScheme: 'light', actionTimeout: 15_000 })

const THEME_FAILED = /Couldn't save your theme/

test.describe('the account menu', () => {
  test('TC-E-1852: picking Dark recolours at once, keeps the menu open, sends one PATCH, and survives a reload and the account', async ({ page }) => {
    const user = await newUser('e2e-ut-switch')
    const api = await apiAs(user)
    await api.stock(us('AAA'))
    await trackPaint(page)
    await openSignedIn(page, user, '/stocks')
    await settled(page)
    await expectScheme(page, 'light')
    const requests = recordRequests(page)
    const writes = themeWrites(page)
    const before = requests.length

    await accountButton(page).click()
    await themeMenuItem(page, 'Dark').click()

    await expectScheme(page, 'dark')
    await expect(themeMenuItem(page, 'Dark')).toBeChecked()
    await expect(page.getByRole('menu')).toBeVisible()
    await expect.poll(() => writes.get()).toEqual([{ theme: 'dark' }])
    expect(apiCalls(requests.slice(before))).toEqual(['PATCH /settings'])
    expect(await storedTheme(page)).toBe('dark')
    await expect.poll(async () => ((await api.settings()) as { theme?: string }).theme).toBe('dark')

    await page.reload()
    await expectScheme(page, 'dark')
    await page.waitForFunction(() => (window as unknown as { __paint: unknown[] }).__paint.length >= 10)
    const { frames } = await page.evaluate(() => ({ frames: (window as unknown as { __paint: { dark: boolean }[] }).__paint }))
    expect(frames.every((f) => f.dark)).toBe(true)
  })

  test('TC-E-1853: System follows the OS live with no request; an explicit Light does not', async ({ page }) => {
    const user = await newUser('e2e-ut-system')
    await openSignedIn(page, user, '/stocks')
    await settled(page)
    const requests = recordRequests(page)
    const before = requests.length

    await page.emulateMedia({ colorScheme: 'dark' })
    await expectScheme(page, 'dark')
    await page.emulateMedia({ colorScheme: 'light' })
    await expectScheme(page, 'light')
    expect(apiCalls(requests.slice(before))).toEqual([])

    await pickTheme(page, 'Light', { close: true })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
    await expectScheme(page, 'light')
    await pickTheme(page, 'System', { close: true })
    await expectScheme(page, 'dark')
    await page.emulateMedia({ colorScheme: 'light' })
    await expectScheme(page, 'light')
  })

  test('TC-E-1863: the switch runs with transitions off for one frame and they work again after it', async ({ page }) => {
    const user = await newUser('e2e-ut-guard')
    await openSignedIn(page, user, '/stocks')
    await settled(page)
    await accountButton(page).click()
    await expect(themeMenuItem(page, 'Dark')).toBeVisible()

    const seen = await page.evaluate(
      () =>
        new Promise<{ during: boolean; guarded: string[]; after: boolean; later: boolean }>((resolve) => {
          const withTransition = [...document.querySelectorAll<HTMLElement>('button, a, [role="menuitemradio"]')].filter((el) => parseFloat(getComputedStyle(el).transitionDuration) > 0).slice(0, 8)
          document.querySelector<HTMLElement>('[role="menuitemradio"][aria-label="Dark"]')!.click()
          const root = document.documentElement
          const during = root.classList.contains('theme-switching')
          const guarded = withTransition.map((el) => getComputedStyle(el).transitionDuration)
          requestAnimationFrame(() =>
            requestAnimationFrame(() =>
              resolve({
                during,
                guarded,
                after: root.classList.contains('theme-switching'),
                later: withTransition.some((el) => parseFloat(getComputedStyle(el).transitionDuration) > 0),
              }),
            ),
          )
        }),
    )

    expect(seen.during).toBe(true)
    expect(seen.guarded.length).toBeGreaterThan(0)
    expect(seen.guarded.every((d) => parseFloat(d) === 0)).toBe(true)
    expect(seen.after).toBe(false)
    expect(seen.later).toBe(true)
    await expect.poll(async () => (await htmlState(page)).dark).toBe(true)
  })

  test('TC-E-1870: in Thai the row is worded in Thai and re-words in place with the menu open and the choice kept', async ({ page }) => {
    const { user } = await userWithLanguage('th', 'e2e-ut-th')
    await openSignedIn(page, user, '/stocks')
    await settled(page)
    await page.getByRole('button', { name: 'เมนูบัญชี' }).click()
    const group = page.getByRole('group', { name: 'ธีม' })
    await expect(group.getByRole('menuitemradio')).toHaveCount(3)
    for (const name of ['สว่าง', 'มืด', 'ตามระบบ']) await expect(themeMenuItem(page, name)).toBeVisible()
    await themeMenuItem(page, 'มืด').click()
    await expectScheme(page, 'dark')

    await switchInPlace(page, 'en')

    await expect(page.getByRole('group', { name: 'Theme' })).toBeVisible()
    await expect(themeMenuItem(page, 'Dark')).toBeChecked()
    for (const name of ['Light', 'System']) await expect(themeMenuItem(page, name)).toBeVisible()
    // An open menu hides the rest of the page from assistive technology, so the trigger is found including hidden ones.
    await expect(page.getByRole('button', { name: 'Account menu', includeHidden: true })).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('menu')).toBeVisible()
  })

  test('TC-E-1869: the existing applyScheme helper still yields a dark page and the store does not undo it', async ({ page }) => {
    const user = await newUser('e2e-ut-helper')
    await openSignedIn(page, user, '/stocks')
    await settled(page)

    await applyScheme(page, 'dark')
    await expectScheme(page, 'dark')
    await guardGone(page)
    await applyScheme(page, 'light')
    await expectScheme(page, 'light')
    await guardGone(page)
    expect(await storedTheme(page)).toBeNull()
  })
})

test.describe('saving and failing', () => {
  test('TC-E-1857: a failed save keeps the theme, offers Retry, Retry saves; the toast is worded in the current language; a 401 raises none', async ({ page }) => {
    const user = await newUser('e2e-ut-fail')
    const api = await apiAs(user)
    await openSignedIn(page, user, '/stocks')
    await settled(page)
    let failing: 'off' | '500' | '401' = '500'
    await page.route('**/api/settings', async (route) => {
      if (route.request().method() !== 'PATCH' || failing === 'off') return route.fallback()
      return route.fulfill({ status: failing === '500' ? 500 : 401, contentType: 'application/problem+json', body: JSON.stringify({ code: failing === '500' ? 'internal' : 'unauthenticated' }) })
    })

    await pickTheme(page, 'Dark', { close: true })
    await expect(toast(page, THEME_FAILED)).toBeVisible()
    await expectScheme(page, 'dark')
    expect(JSON.parse((await unsavedTheme(page)) ?? 'null')).toMatchObject({ theme: 'dark' })
    failing = 'off'
    await toast(page, THEME_FAILED).getByRole('button', { name: 'Retry' }).click()
    await expect.poll(async () => ((await api.settings()) as { theme?: string }).theme).toBe('dark')
    await expect(toast(page, THEME_FAILED)).toHaveCount(0)
    expect(await unsavedTheme(page)).toBeNull()

    failing = '500'
    await switchInPlace(page, 'th')
    await pickTheme(page, 'สว่าง', { close: true })
    await expect(toast(page, /บันทึกธีมไม่สำเร็จ/)).toBeVisible()
    await expectScheme(page, 'light')
    await expect(toast(page, /^.*Couldn't save/)).toHaveCount(0)

    await expect(toast(page, /บันทึกธีมไม่สำเร็จ/)).toHaveCount(0, { timeout: 20_000 })
    failing = '401'
    const patches = page.waitForRequest((r) => r.method() === 'PATCH' && r.url().includes('/api/settings'))
    await pickTheme(page, 'มืด', { close: true })
    await patches
    await expectScheme(page, 'dark')
    await page.waitForTimeout(1500)
    await expect(page.locator('[data-sonner-toast]').filter({ hasText: /ธีม|theme/i })).toHaveCount(0)
  })
})

test.describe('before sign-in', () => {
  test('TC-E-1856: the auth page switch sends nothing and is remembered; sign-in then takes the account value, or keeps the device choice when the account has none', async ({ browser }) => {
    const withAccount = await newUser('e2e-ut-guest-a')
    await (await apiAs(withAccount)).saveSettings({ theme: 'light' })
    const noAccount = await newUser('e2e-ut-guest-b')

    for (const [user, expected, writesSeen] of [[withAccount, 'light', 0], [noAccount, 'dark', 0]] as const) {
      const context = await browser.newContext({ locale: 'en-US', colorScheme: 'light' })
      try {
        const page = await context.newPage()
        const requests = recordRequests(page)
        await page.goto('/auth/sign-in')
        await pickThemeOnAuth(page, 'Dark')
        await expectScheme(page, 'dark')
        await expect(authThemeButton(page)).toHaveAccessibleName('Theme: Dark')
        expect(apiCalls(requests)).toEqual([])
        expect(await storedTheme(page)).toBe('dark')
        await page.reload()
        await expectScheme(page, 'dark')

        const writes = themeWrites(page)
        await fillSignIn(page, user.email, PASSWORD)
        await page.getByRole('button', { name: 'Sign in' }).click()
        await expect(page).toHaveURL(/\/stocks/)
        await expectScheme(page, expected)
        expect(await storedTheme(page)).toBe(expected)
        expect(writes.get().length).toBe(writesSeen)
      } finally {
        await context.close()
      }
    }
  })
})
