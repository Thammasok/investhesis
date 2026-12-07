import { expect, test, type Page } from '@playwright/test'
import { accountLanguage, apiCalls, pickLanguage, pressToggle, recordRequests, settingsWrites, storedLanguage, switchInPlace, userWithLanguage } from './lib/i18n.ts'
import { arrow, emailLink, fillSignIn, mailFor, MOCK_API_ORIGIN, openSignedIn, settled, toast, us } from './lib/sl.ts'
import thStocks from '../apps/web/src/i18n/locales/th/stocks.ts'
import thLists from '../apps/web/src/i18n/locales/th/lists.ts'
import thProblems from '../apps/web/src/i18n/locales/th/problems.ts'
import thCommon from '../apps/web/src/i18n/locales/th/common.ts'
import { recordContrast } from './lib/axe.ts'
import { focusRingContrast } from './lib/contrast.ts'
import { trackPointer, pointerUsed } from './lib/hc.ts'

// i18n v2.0 T-008. Every spec in this file names its language: the context locale is en-US unless a case says otherwise.
// A wrong locator should fail in seconds, not wait out the test timeout.
test.use({ locale: 'en-US', actionTimeout: 15_000 })

const seedFive = async (lng: 'en' | 'th' | null = null) => {
  const seed = await userWithLanguage(lng)
  for (const t of ['AAA', 'BBB', 'CCC', 'DDD', 'EEE']) await seed.api.stock(us(t, { gicsSector: 'Energy' }))
  return seed
}
const stocksHeading = (page: Page, text: string) => expect(page.getByRole('heading', { level: 1, name: text })).toBeVisible()

test.describe('switching and saving', () => {
  test('TC-E-1000: the account menu switches the page at once, saves once, and the next load is Thai', async ({ page }) => {
    const { user, api } = await seedFive()
    await openSignedIn(page, user, '/stocks')
    await settled(page)
    await stocksHeading(page, 'Stocks')
    const writes = settingsWrites(page)
    const requests = recordRequests(page)
    await page.evaluate(() => ((window as unknown as { __m: number }).__m = 1))
    const url = page.url()
    const before = requests.length

    await pickLanguage(page, 'ไทย')

    await stocksHeading(page, 'หุ้น')
    expect(await page.title()).toMatch(/^หุ้น/)
    expect(page.url()).toBe(url)
    expect(await page.evaluate(() => (window as unknown as { __m?: number }).__m)).toBe(1)
    await expect.poll(() => writes.length).toBe(1)
    expect(writes[0]).toEqual({ method: 'PATCH', body: { language: 'th' } })
    expect(apiCalls(requests.slice(before))).toEqual(['PATCH /settings'])
    expect(await accountLanguage(api)).toBe('th')
    await page.reload()
    await stocksHeading(page, 'หุ้น')
    expect(await page.locator('html').getAttribute('lang')).toBe('th')
  })

  test('TC-E-1002: a second browser follows the account at sign-in, a switch is saved, and the first browser changes only when it signs in again', async ({ browser }) => {
    test.setTimeout(150_000)
    const { user, api } = await userWithLanguage(null)
    await api.stock(us('AAA'))
    const a = await (await browser.newContext({ locale: 'en-US' })).newPage()
    const b = await (await browser.newContext({ locale: 'en-US' })).newPage()
    // Contexts made with browser.newContext outlive the test; left open, these two signed-in pages stayed in the worker's
    // browser for the rest of the run (seen on one worker as extra pages in a later test's trace, test-speed TS-1).
    try {
      const signIn = async (p: Page, lng: 'en' | 'th') => {
        await p.goto('/auth/sign-in')
        await fillSignInIn(p, user.email, user.password, lng)
      }
      await signIn(a, 'en')
      await stocksHeading(a, 'Stocks')
      await pickLanguage(a, 'ไทย')
      await expect.poll(() => accountLanguage(api)).toBe('th')

      await signIn(b, 'en')
      await stocksHeading(b, 'หุ้น')
      await pickLanguage(b, 'English')
      await expect.poll(() => accountLanguage(api)).toBe('en')

      await expect(a.getByRole('heading', { level: 1, name: 'หุ้น' })).toBeVisible()
      await a.getByRole('button', { name: 'เมนูบัญชี' }).click()
      await a.getByRole('menuitem', { name: 'ออกจากระบบ' }).click()
      await expect(a).toHaveURL(/\/auth\/sign-in/)
      await fillSignInIn(a, user.email, user.password, await storedLanguage(a) === 'th' ? 'th' : 'en')
      await stocksHeading(a, 'Stocks')
    } finally {
      await Promise.all([a.context().close(), b.context().close()])
    }
  })

  test('TC-E-1004: a blocked save keeps Thai, raises the toast each time, and a reload keeps the browser language while the account is unchanged', async ({ page }) => {
    const { user, api } = await seedFive()
    await openSignedIn(page, user, '/stocks')
    await settled(page)
    let blocked = true
    await page.route('**/api/settings', (route) => (blocked && route.request().method() === 'PATCH' ? route.abort('failed') : route.continue()))

    await pickLanguage(page, 'ไทย')
    // Deviation from the designed text: the toast is worded in the language after the switch, so the first switch from English shows the Thai copy.
    const copy = 'บันทึกภาษาไม่สำเร็จ ภาษานี้จะใช้บนอุปกรณ์นี้จนกว่าจะลองอีกครั้ง'
    await expect(toast(page, copy)).toHaveCount(1)
    await stocksHeading(page, 'หุ้น')
    await toast(page, copy).getByRole('button', { name: 'ลองอีกครั้ง' }).click()
    await expect(toast(page, copy)).toHaveCount(1)
    await page.reload()
    await stocksHeading(page, 'หุ้น')
    expect(await accountLanguage(api)).toBeNull()

    blocked = false
    await pickLanguage(page, 'English')
    await pickLanguage(page, 'ไทย')
    await expect.poll(() => accountLanguage(api)).toBe('th')
  })

  test('TC-E-1004: Retry after the block is lifted saves th and raises no toast', async ({ page }) => {
    const { user, api } = await seedFive()
    await openSignedIn(page, user, '/stocks')
    await settled(page)
    let blocked = true
    await page.route('**/api/settings', (route) => (blocked && route.request().method() === 'PATCH' ? route.abort('failed') : route.continue()))
    await pickLanguage(page, 'ไทย')
    const copy = 'บันทึกภาษาไม่สำเร็จ'
    await expect(toast(page, copy)).toHaveCount(1)
    await toast(page, copy).getByRole('button', { name: 'ลองอีกครั้ง' }).click()
    await expect(toast(page, copy)).toHaveCount(1)

    blocked = false
    await toast(page, copy).getByRole('button', { name: 'ลองอีกครั้ง' }).last().click()

    await expect.poll(() => accountLanguage(api)).toBe('th')
    await expect(toast(page, copy)).toHaveCount(0)
  })
})

async function fillSignInIn(page: Page, email: string, password: string, lng: 'en' | 'th') {
  await page.getByLabel(lng === 'th' ? 'อีเมล' : 'Email').fill(email)
  await page.getByLabel(lng === 'th' ? 'รหัสผ่าน' : 'Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: lng === 'th' ? 'เข้าสู่ระบบ' : 'Sign in' }).click()
}

test.describe('before sign-in', () => {
  test('TC-E-1001: the toggle is on every auth page, remembers the choice, and the account language wins at sign-in', async ({ page }) => {
    test.setTimeout(120_000)
    const { user } = await userWithLanguage('th')
    const requests = recordRequests(page)
    await page.goto('/auth/sign-in')
    await page.getByLabel('Email').fill(user.email)
    const before = requests.length

    await pressToggle(page, 'ไทย')

    await expect(page.getByLabel('อีเมล')).toHaveValue(user.email)
    expect(apiCalls(requests.slice(before))).toEqual([])
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'เข้าสู่ระบบบัญชีของคุณ' })).toBeVisible()
    for (const path of ['/auth/forgot-password', '/auth/check-email', '/auth/link-expired']) {
      await page.goto(path)
      await expect(page.getByRole('radiogroup', { name: 'ภาษา' })).toBeVisible()
    }
    // The reset page is reached through a real email link.
    await page.goto('/auth/forgot-password')
    await page.getByLabel('อีเมล').fill(user.email)
    await page.getByRole('button', { name: 'ส่งลิงก์รีเซ็ต' }).click()
    const [mail] = await mailFor(user.email)
    await page.goto(emailLink(mail!))
    await expect(page).toHaveURL(/\/auth\/reset-password$/)
    await expect(page.getByRole('radiogroup', { name: 'ภาษา' })).toBeVisible()

    await page.context().clearCookies()
    await page.evaluate(() => localStorage.clear())
    await page.goto('/auth/sign-in')
    await pressToggle(page, 'ไทย')
    await pressToggle(page, 'English')
    await fillSignIn(page, user.email, user.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'หุ้น' }).or(page.getByText('ยังไม่มีหุ้น')).first()).toBeVisible()
    expect(await storedLanguage(page)).toBe('th')
    expect(await page.locator('html').getAttribute('lang')).toBe('th')
  })

  const CASES = [
    ['th-TH', 'th-TH', 'th'], ['th', 'th', 'th'], ['en-US', 'en-US', 'en'], ['fr-FR', 'fr-FR', 'en'],
  ] as const
  for (const [locale, accept, expected] of CASES) {
    test(`TC-E-1003: a fresh browser with ${locale} shows ${expected} and writes nothing`, async ({ browser }) => {
      const context = await browser.newContext({ locale, extraHTTPHeaders: { 'Accept-Language': accept } })
      const page = await context.newPage()
      const requests = recordRequests(page)

      await page.goto('/auth/sign-in')

      await expect(page.locator('html')).toHaveAttribute('lang', expected)
      await expect(page.getByRole('heading', { level: 1, name: expected === 'th' ? 'เข้าสู่ระบบบัญชีของคุณ' : 'Sign in to your account' })).toBeVisible()
      expect(requests.filter((r) => r.method() !== 'GET' && !r.url().includes('/@vite'))).toEqual([])
      expect(await storedLanguage(page)).toBeNull()
      await context.close()
    })
  }

  test('TC-E-1003: navigator.languages [en-US, th] shows English (the English tag comes first)', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'en-US' })
    await context.addInitScript(() => Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'th'] }))
    const page = await context.newPage()

    await page.goto('/auth/sign-in')

    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to your account' })).toBeVisible()
    await context.close()
  })
})

test.describe('keyboard only', () => {
  test.use({ actionTimeout: 15_000 })

  test('TC-E-1013: the menu radios are reachable in order, Enter picks and returns focus, Escape changes nothing', async ({ page }) => {
    test.setTimeout(120_000)
    await trackPointer(page)
    const { user } = await seedFive()
    await openSignedIn(page, user, '/stocks')
    await settled(page)
    const focusedName = () => page.evaluate(() => (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').trim())

    for (let i = 0; i < 60 && !/^(Account menu|เมนูบัญชี)$/.test(await focusedName()); i++) await page.keyboard.press('Tab')
    expect(await focusedName()).toBe('Account menu')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menu')).toBeVisible()
    const seen: string[] = [await focusedName()]
    for (let i = 0; i < 6 && !seen.includes('ไทย'); i++) {
      await arrow(page, 'ArrowDown')
      seen.push(await focusedName())
    }
    expect(seen.filter((n) => n === 'English' || n === 'ไทย')).toEqual(['English', 'ไทย'])
    await expect(page.getByRole('menuitemradio', { name: 'English' })).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('Enter')

    await expect(page.locator('html')).toHaveAttribute('lang', 'th')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'เมนูบัญชี' })).toBeFocused()
    const ring = await focusRingContrast(page.getByRole('button', { name: 'เมนูบัญชี' }))
    recordContrast('TC-E-1013 focus ring', ring?.ratio ?? 0, 3)

    await page.keyboard.press('Enter')
    for (let i = 0; i < 6 && (await focusedName()) !== 'English'; i++) await arrow(page, 'ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')

    await page.keyboard.press('Enter')
    await expect(page.getByRole('menu')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    expect(await pointerUsed(page)).toBe(false)
  })

  test('TC-E-1014: on the sign-in page the toggle comes before the email field, arrows move, Space picks and never empties it', async ({ page }) => {
    await trackPointer(page)
    await page.goto('/auth/sign-in')
    const group = page.getByRole('radiogroup', { name: 'Language' })
    const active = () => page.evaluate(() => (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? document.activeElement?.tagName ?? '').trim())

    // A fresh auth page focuses its h1 (AuthHeading), so the toggle, which sits above it, is reached with Shift+Tab (finding F-I18N-3 below).
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(group.getByRole('radio', { name: 'English' })).toBeFocused()
    await arrow(page, 'ArrowRight')
    await expect(group.getByRole('radio', { name: 'ไทย' })).toBeFocused()
    await page.keyboard.press('Space')
    await expect(page.locator('html')).toHaveAttribute('lang', 'th')
    await page.keyboard.press('Space')
    await expect(page.getByRole('radiogroup', { name: 'ภาษา' }).getByRole('radio', { name: 'ไทย' })).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('Tab')
    await expect(page.getByLabel('อีเมล')).toBeFocused()
    await page.keyboard.type('a@example.test')
    await page.keyboard.press('Shift+Tab')
    await expect(page.getByRole('radiogroup', { name: 'ภาษา' }).getByRole('radio', { name: 'ไทย' })).toBeFocused()
    await arrow(page, 'ArrowLeft')
    await expect(page.getByRole('radiogroup', { name: 'ภาษา' }).getByRole('radio', { name: 'English' })).toBeFocused()
    await page.keyboard.press('Space')

    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.getByLabel('Email')).toHaveValue('a@example.test')
    await expect(group.getByRole('radio', { name: 'English' })).toHaveAttribute('aria-checked', 'true')
    expect(await active()).toBe('English')
    expect(await pointerUsed(page)).toBe(false)
  })
})

test.describe('finding F-I18N-3', () => {
  test.fail('TC-E-1014 [F-I18N-3]: the first Tab on a fresh sign-in page lands on the language toggle, before the email field', async ({ page }) => {
    await page.goto('/auth/sign-in')

    await page.keyboard.press('Tab')

    await expect(page.getByRole('radiogroup', { name: 'Language' }).getByRole('radio', { name: 'English' })).toBeFocused()
  })
})

test.describe('in place', () => {
  test('TC-E-1017: the Filters sheet, the thesis dialog and the concentration page keep their state when the language switches', async ({ page }) => {
    test.setTimeout(120_000)
    const { user, api } = await seedFive()
    const stocks = await api.stocks()
    await openSignedIn(page, user, '/stocks?gicsSector=Energy')
    await settled(page)

    // A modal sheet makes the menu inert, so the switch goes through the app's own i18next instance (no save), as an open dialog allows.
    await page.getByRole('button', { name: /^Filters/ }).click()
    await expect(page.getByRole('dialog', { name: 'Filters' })).toBeVisible()
    const search = new URL(page.url()).search
    const requests = recordRequests(page)
    const before = requests.length
    await switchInPlace(page, 'th')
    await expect(page.getByRole('dialog', { name: 'ตัวกรอง' })).toBeVisible()
    expect(new URL(page.url()).search).toBe(search)
    expect(apiCalls(requests.slice(before))).toEqual([])
    await expect(page.getByRole('checkbox', { checked: true }).first()).toBeVisible()
    await page.keyboard.press('Escape')
    await switchInPlace(page, 'en')

    await openSignedIn(page, user, `/stocks/${stocks[0]!.id}`)
    await settled(page)
    await page.getByRole('button', { name: /^Add first entry|^Add entry/ }).first().click()
    const note = page.getByRole('dialog').getByRole('textbox', { name: /^Thesis/ })
    await note.fill('typed before the switch')
    await switchInPlace(page, 'th')
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByRole('dialog').getByRole('textbox', { name: /^วิทยานิพนธ์/ })).toHaveValue('typed before the switch')
    await page.keyboard.press('Escape')

    await openSignedIn(page, user, '/concentration?lens=gicsSector')
    await settled(page)
    const writes = settingsWrites(page)
    const requests2 = recordRequests(page)
    const before2 = requests2.length
    const href = page.url()
    await pickLanguage(page, 'ไทย')
    await expect.poll(() => writes.length).toBe(1)
    expect(apiCalls(requests2.slice(before2))).toEqual(['PATCH /settings'])
    expect(page.url()).toBe(href)
  })

  test('TC-E-1020: html lang and the tab title are Thai on every page and after Back; the title follows a switch in place', async ({ page }) => {
    test.setTimeout(120_000)
    const { user, api } = await seedFive('th')
    const stocks = await api.stocks()
    await openSignedIn(page, user, '/stocks')
    await settled(page)
    await expect(page.locator('html')).toHaveAttribute('lang', 'th')
    const titles: string[] = []
    for (const name of ['การกระจุกตัว', 'ห่วงโซ่คุณค่า', 'รายการ', 'นำเข้า/ส่งออก', 'หุ้น']) {
      await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('link', { name, exact: true }).click()
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('lang', 'th')
      titles.push(await page.title())
    }
    expect(titles.every((t) => /[฀-๿]/.test(t))).toBe(true)
    await page.getByRole('link', { name: stocks[0]!.ticker, exact: true }).click()
    await expect(page).toHaveURL(/\/stocks\/[0-9a-f-]+$/)
    await expect(page).toHaveTitle(`${stocks[0]!.ticker} · Investhesis`)
    await pickLanguage(page, 'English')
    // The title of a stock page is its ticker, which has no language: it stays while the page words change.
    await expect(page).toHaveTitle(`${stocks[0]!.ticker} · Investhesis`)
    await page.goBack()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.getByRole('heading', { level: 1, name: 'Stocks' })).toBeVisible()
    await pickLanguage(page, 'ไทย')
    await expect.poll(() => page.title()).toMatch(/^หุ้น/)
  })
})

test.describe('accounts and modes', () => {
  test('TC-E-1021: in one browser a second user with no saved language keeps the screen language, a switch does not touch the first account', async ({ page }) => {
    test.setTimeout(150_000)
    const U = await userWithLanguage('th')
    const V = await userWithLanguage(null)
    const writes = settingsWrites(page)
    await page.goto('/auth/sign-in')
    await fillSignInIn(page, U.user.email, U.user.password, 'en')
    await expect(page.getByRole('heading', { level: 1, name: 'หุ้น' }).or(page.getByText('ยังไม่มีหุ้น')).first()).toBeVisible()
    await page.getByRole('button', { name: 'เมนูบัญชี' }).click()
    await page.getByRole('menuitem', { name: 'ออกจากระบบ' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'เข้าสู่ระบบบัญชีของคุณ' })).toBeVisible()

    await fillSignInIn(page, V.user.email, V.user.password, 'th')
    await expect(page.getByRole('navigation', { name: 'เมนูหลัก' })).toBeVisible()
    expect(writes).toEqual([])
    await pickLanguage(page, 'English')
    await expect.poll(() => accountLanguage(V.api)).toBe('en')
    expect(await accountLanguage(U.api)).toBe('th')
    await page.getByRole('button', { name: 'Account menu' }).click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to your account' })).toBeVisible()

    await fillSignInIn(page, U.user.email, U.user.password, 'en')
    await expect(page.getByRole('navigation', { name: 'เมนูหลัก' })).toBeVisible()
  })

  test.describe('mock mode', { tag: '@serial' }, () => {
    const MOCK = `http://localhost:${process.env.E2E_MOCK_WEB_PORT ?? '5273'}`
    test.use({ baseURL: MOCK })
    const setMockLanguage = (language: string | null) => fetch(`${MOCK_API_ORIGIN}/settings`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ language }) })

    test('TC-E-1022: the switch works with no session, saves, survives a reload, and the fixed mock user is restored', async ({ page }) => {
      const before = (await (await fetch(`${MOCK_API_ORIGIN}/settings`)).json()) as { language: string | null }
      try {
        await page.goto('/stocks')
        await stocksHeading(page, 'Stocks')
        const writes = settingsWrites(page)

        await pickLanguage(page, 'ไทย')
        await expect.poll(() => writes.length).toBe(1)
        await pickLanguage(page, 'English')
        await pickLanguage(page, 'ไทย')
        await page.reload()

        await stocksHeading(page, 'หุ้น')
        expect(((await (await fetch(`${MOCK_API_ORIGIN}/settings`)).json()) as { language: string | null }).language).toBe('th')
      } finally {
        await setMockLanguage(before.language)
      }
      expect(((await (await fetch(`${MOCK_API_ORIGIN}/settings`)).json()) as { language: string | null }).language).toBe(before.language)
    })
  })

  test('TC-E-1023: failures read in Thai: the error page, the dialog errors, the existing-stock link, and a failed settings read shows nothing', async ({ page }) => {
    test.setTimeout(150_000)
    const { user, api } = await seedFive('th')
    await api.list('Core')
    const problem = (status: number, code: string, extra: Record<string, unknown> = {}) => ({ status, contentType: 'application/problem+json', body: JSON.stringify({ type: 'about:blank', title: 'T', status, code, detail: 'English detail text', ...extra }) })
    await page.route('**/api/settings', (route) => (route.request().method() === 'GET' ? route.abort('failed') : route.continue()))
    await openSignedIn(page, user, '/stocks')
    await settled(page)
    // The saved language cannot be read, so the area opens in the browser's language, with no toast and no error page.
    await expect(page.getByRole('heading', { level: 1, name: 'Stocks' })).toBeVisible()
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0)
    await page.unroute('**/api/settings')

    await page.route('**/api/lists', (route) => (route.request().method() === 'POST' ? route.fulfill(problem(409, 'list_name_taken')) : route.continue()))
    await page.goto('/lists')
    await page.getByRole('button', { name: new RegExp(thLists.newList) }).first().click()
    await page.getByRole('dialog').getByRole('textbox').fill('Core')
    await page.getByRole('dialog').getByRole('button', { name: thLists.nameDialog.create }).click()
    await expect(page.getByRole('dialog')).toContainText(thProblems.list_name_taken)
    await expect(page.locator('body')).not.toContainText('English detail text')

    const stocks = await api.stocks()
    await page.route('**/api/stocks', (route) => (route.request().method() === 'POST' ? route.fulfill(problem(409, 'stock_exists', { existingStockId: stocks[0]!.id })) : route.continue()))
    await page.goto('/stocks/new')
    await page.getByRole('radio', { name: 'US', exact: true }).click()
    await page.getByRole('textbox', { name: new RegExp(`^${thStocks.fields.ticker}`) }).fill('AAA')
    await page.getByRole('textbox', { name: new RegExp(`^${thStocks.fields.name}`) }).fill('Dup')
    await page.getByRole('combobox', { name: new RegExp(`^${thStocks.fields.exchange}`) }).click()
    await page.getByRole('option', { name: 'NASDAQ' }).click()
    await page.getByRole('button', { name: thStocks.form.saveStock }).click()
    await expect(page.getByRole('alert')).toContainText('ไว้แล้ว')
    await expect(page.getByRole('alert').getByRole('link')).toHaveAttribute('href', `/stocks/${stocks[0]!.id}`)
    await expect(page.locator('body')).not.toContainText('English detail text')

    await page.unroute('**/api/stocks')
    await page.route('**/api/stocks', (route) => (route.request().method() === 'GET' ? route.abort('failed') : route.continue()))
    await page.goto('/stocks')
    await expect(page.getByRole('button', { name: thCommon.routeError.reload })).toBeVisible()
    await page.unroute('**/api/stocks')
    await page.goto('/nope')
    await expect(page.getByRole('heading', { level: 1, name: 'ไม่พบหน้านี้' })).toBeVisible()
  })
})
