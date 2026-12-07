import { expect, test } from '@playwright/test'
import { apiCalls, recordRequests } from './lib/i18n.ts'
import { accountMenu, fillSignIn, PASSWORD, signInUI, signOutViaMenu } from './lib/kit.ts'
import { apiAs, newUser, openSignedIn, settled } from './lib/sl.ts'
import { expectScheme, pickTheme, rememberTheme, seedStorage, storedTheme, THEME_KEY, themeWrites, trackPaint, UNSAVED_KEY, unsavedTheme } from './lib/ut.ts'

// ui-theme v1.0 T-005: the choice across devices, tabs and users (TC-E-1854, 1855, 1858, 1867, 1868). A wrong locator should fail in seconds.
test.use({ locale: 'en-US', colorScheme: 'light', actionTimeout: 15_000 })

const getsOfSettings = (requests: { url(): string; method(): string }[]) => apiCalls(requests).filter((c) => c === 'GET /settings').length

test('TC-E-1854: a second device takes the account theme at sign-in, paints it from the first frame later, and a user with none keeps the device choice', async ({ browser }) => {
  test.setTimeout(120_000)
  const user = await newUser('e2e-ut-dev')
  const other = await newUser('e2e-ut-dev-v')
  const a = await (await browser.newContext({ locale: 'en-US', colorScheme: 'light' })).newPage()
  const bContext = await browser.newContext({ locale: 'en-US', colorScheme: 'light' })
  const b = await bContext.newPage()
  try {
    await openSignedIn(a, user, '/stocks')
    await settled(a)
    await pickTheme(a, 'Dark', { close: true })
    await expect.poll(async () => (await (await apiAs(user)).settings() as { theme?: string }).theme).toBe('dark')

    await trackPaint(bContext)
    const requests = recordRequests(b)
    await openSignedIn(b, user, '/stocks')
    await settled(b)
    await expectScheme(b, 'dark')
    expect(await storedTheme(b)).toBe('dark')
    expect(getsOfSettings(requests)).toBe(1)

    await b.reload()
    await b.waitForFunction(() => (window as unknown as { __paint?: unknown[] }).__paint!.length >= 15)
    const { frames } = await b.evaluate(() => ({ frames: (window as unknown as { __paint: { dark: boolean }[] }).__paint }))
    expect(frames.every((f) => f.dark)).toBe(true)

    await signOutViaMenu(b)
    await expectScheme(b, 'dark')

    const writes = themeWrites(b)
    await signInUI(b, other.email)
    await expect(b).toHaveURL(/\/stocks/)
    await expectScheme(b, 'dark')
    expect(writes.get()).toEqual([])
    expect(((await (await apiAs(other)).settings()) as { theme?: string | null }).theme ?? null).toBeNull()
  } finally {
    await a.context().close()
    await bContext.close()
  }
})

test('TC-E-1855: two tabs stay in step, with no reload and no request from the other tab, and an invalid storage value is ignored', async ({ browser }) => {
  const user = await newUser('e2e-ut-tabs')
  const context = await browser.newContext({ locale: 'en-US', colorScheme: 'dark' })
  try {
    const one = await context.newPage()
    const two = await context.newPage()
    await openSignedIn(one, user, '/stocks')
    await openSignedIn(two, user, '/stocks')
    await settled(one)
    await settled(two)
    await two.evaluate(() => ((window as unknown as { __m: number }).__m = 1))
    const requests = recordRequests(two)
    const before = requests.length
    await expectScheme(two, 'dark')

    await pickTheme(one, 'Light', { close: true })
    await expectScheme(two, 'light')
    await pickTheme(one, 'Dark', { close: true })
    await expectScheme(two, 'dark')
    await pickTheme(one, 'System', { close: true })
    await expectScheme(two, 'dark')
    await pickTheme(one, 'Light', { close: true })
    await expectScheme(two, 'light')

    await one.evaluate((k) => localStorage.setItem(k, 'sepia'), THEME_KEY)
    await two.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
    await expectScheme(two, 'light')
    expect(await two.evaluate(() => (window as unknown as { __m?: number }).__m)).toBe(1)
    expect(apiCalls(requests.slice(before))).toEqual([])
  } finally {
    await context.close()
  }
})

test('TC-E-1858: an unsaved device choice of this user wins over the account; another user\'s mark does not', async ({ browser }) => {
  const user = await newUser('e2e-ut-mark')
  const stranger = await newUser('e2e-ut-mark-v')
  await (await apiAs(user)).saveSettings({ theme: 'light' })

  for (const [markUser, expected, kept] of [[user.id, 'dark', true], [stranger.id, 'light', true]] as const) {
    const context = await browser.newContext({ locale: 'en-US', colorScheme: 'light' })
    try {
      const page = await context.newPage()
      await seedStorage(context, { [THEME_KEY]: 'dark', [UNSAVED_KEY]: JSON.stringify({ userId: markUser, theme: 'dark' }) })
      const writes = themeWrites(page)
      await openSignedIn(page, user, '/stocks')
      await settled(page)
      await expectScheme(page, expected)
      expect(await storedTheme(page)).toBe(expected)
      expect((await unsavedTheme(page)) !== null, 'the mark is left alone').toBe(kept)
      expect(writes.get()).toEqual([])
    } finally {
      await context.close()
    }
  }
})

test('TC-E-1867: two users in one browser each get their own account theme at sign-in, one read per sign-in, and the guest page keeps the last scheme', async ({ page }) => {
  test.setTimeout(120_000)
  const u = await newUser('e2e-ut-two-u')
  const v = await newUser('e2e-ut-two-v')
  await (await apiAs(u)).saveSettings({ theme: 'dark' })
  await (await apiAs(v)).saveSettings({ theme: 'light' })
  const requests = recordRequests(page)

  await signInUI(page, u.email)
  await expectScheme(page, 'dark')
  await signOutViaMenu(page)
  await expectScheme(page, 'dark')
  await signInUI(page, v.email)
  await expect(page).toHaveURL(/\/stocks/)
  await expectScheme(page, 'light')
  expect(await storedTheme(page)).toBe('light')
  await signOutViaMenu(page)
  await expectScheme(page, 'light')
  await signInUI(page, u.email)
  await expect(page).toHaveURL(/\/stocks/)
  await expectScheme(page, 'dark')
  await settled(page)
  expect(getsOfSettings(requests)).toBe(3)
})

test('TC-E-1868: a failed save survives a reload and a sign-in, is not re-sent by itself, and a later successful pick clears it', async ({ page }) => {
  test.setTimeout(120_000)
  const user = await newUser('e2e-ut-unsaved')
  const api = await apiAs(user)
  await api.saveSettings({ theme: 'light' })
  await openSignedIn(page, user, '/stocks')
  await settled(page)
  await page.route('**/api/settings', (route) => (route.request().method() === 'PATCH' ? route.fulfill({ status: 500, contentType: 'application/problem+json', body: '{"code":"internal"}' }) : route.fallback()))

  await pickTheme(page, 'Dark', { close: true })
  await expect.poll(() => unsavedTheme(page)).not.toBeNull()
  await page.reload()
  await expectScheme(page, 'dark')
  await page.unroute('**/api/settings')

  const writes = themeWrites(page)
  await signOutViaMenu(page)
  await fillSignIn(page, user.email, PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/stocks/)
  await settled(page)
  await expectScheme(page, 'dark')
  expect(writes.get()).toEqual([])
  expect(((await api.settings()) as { theme?: string }).theme).toBe('light')
  expect(await unsavedTheme(page)).not.toBeNull()

  await accountMenu(page).waitFor()
  await pickTheme(page, 'Light', { close: true })
  await pickTheme(page, 'Dark', { close: true })
  await expect.poll(async () => ((await api.settings()) as { theme?: string }).theme).toBe('dark')
  await expect.poll(() => unsavedTheme(page)).toBeNull()
})
