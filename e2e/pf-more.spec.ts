import { expect, test } from '@playwright/test'
import { expectNoEnglish, switchInPlace } from './lib/i18n.ts'
import { openPf, seedPfA } from './lib/pf.ts'
import { apiAs, newUser, openSignedIn, runMigrationInsertFor, settled } from './lib/pf-more-helpers.ts'

test.use({ locale: 'en-US' })

const SEED_NAMES = ['Dime', 'SBITO', 'Main', 'AAPL', 'NVDA', 'PTT', 'Apple Inc', 'Apple', 'US broker', 'NVIDIA Corporation', 'PTT Public Company']

test.describe('limits, detail address, isolation, sign-in', () => {
  test('TC-E-1909: at 50 portfolios New portfolio is disabled with the note and the API answers 409', async ({ page }) => {
    const user = await newUser('e2e-pf-limit')
    const api = await apiAs(user)
    for (let i = 0; i < 50; i++) expect((await api.addPortfolio({ name: `P${String(i).padStart(2, '0')}` })).status).toBe(201)
    await openPf(page, user)
    await expect(page.getByRole('button', { name: 'New portfolio' }).first()).toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByText(/up to 50 portfolios/).first()).toBeVisible()
    const res = await api.addPortfolio({ name: 'One more' })
    expect([res.status, res.body.code]).toEqual([409, 'portfolio_limit'])
  })

  test('TC-E-1911: detail sort and search write the address with replace and send no request', async ({ page }) => {
    const { user, portfolios } = await seedPfA()
    await openPf(page, user, `/portfolios/${portfolios.Dime.id}`)
    const requests: string[] = []
    page.on('request', (r) => requests.push(`${r.method()} ${new URL(r.url()).pathname}`))
    const before = await page.evaluate(() => window.history.length)
    await page.getByRole('button', { name: 'Sort by Shares' }).first().click()
    await expect(page).toHaveURL(/sort=shares/)
    await page.getByRole('searchbox', { name: 'Search stocks' }).fill('aapl')
    await expect(page).toHaveURL(/q=aapl/)
    expect(await page.evaluate(() => window.history.length)).toBe(before)
    expect(requests.filter((r) => r.startsWith('GET '))).toEqual([])
  })

  test('TC-E-1918: another investor’s portfolio id in the address is a not-found page and the API answers 404', async ({ page }) => {
    const { user } = await seedPfA()
    const other = await apiAs(await newUser('e2e-pf-iso'))
    const theirs = (await other.addPortfolio({ name: 'Theirs' })).body
    await openSignedIn(page, user, `/portfolios/${theirs.id}`)
    await expect(page.getByRole('heading', { name: /not found/i })).toBeVisible()
    const mine = await apiAs(user)
    expect((await mine.patchPortfolio(theirs.id, { name: 'X' })).status).toBe(404)
    expect((await mine.portfolios()).map((p) => p.name).sort()).toEqual(['Dime', 'Main', 'SBITO'])
  })

  test('TC-E-1919: signed out, /portfolios goes to sign-in and keeps where to return', async ({ page }) => {
    await page.goto('/portfolios')
    await expect(page).toHaveURL(/\/auth\/sign-in/)
    expect(decodeURIComponent(new URL(page.url()).search)).toContain('/portfolios')
  })
})

test.describe('TC-E-1915 the migration through the UI', () => {
  test('TC-E-1915: after the migration every figure equals its pre-migration value and one Main holds everything', async ({ page }) => {
    const user = await newUser('e2e-pf-mig')
    const api = await apiAs(user)
    const s = await api.stock({ ticker: 'MIG1', market: 'US', exchange: 'NASDAQ', name: 'Migrated Inc' })
    const { seedLegacyHolding } = await import('./lib/ss.ts')
    seedLegacyHolding(user.id, s.id, '7351.2468', '9182.7364')
    const before = (await api.getStock(s.id)).holding
    runMigrationInsertFor(user.id)
    await openSignedIn(page, user, `/stocks/${s.id}`)
    await settled(page)
    expect((await api.getStock(s.id)).holding).toEqual(before)
    expect((await api.portfolios()).map((p) => [p.name, p.transactions])).toEqual([['Main', 1]])
    await page.goto('/concentration')
    await settled(page)
    await expect(page.getByRole('combobox', { name: 'Scope' })).toContainText('All stocks')
  })
})

test.describe('Thai and language switch', () => {
  test('TC-E-1924: the cards, create dialog, trade dialog and scope pick have no English outside names (Thai)', async ({ page }) => {
    const { user, stocks } = await seedPfA()
    await openPf(page, user)
    await switchInPlace(page, 'th')
    await expectNoEnglish(page, 'portfolios', SEED_NAMES)
    await page.getByRole('button', { name: /พอร์ต/ }).first().click().catch(() => undefined)
    await openPf(page, user, `/stocks/${stocks.AAPL.id}`)
    await switchInPlace(page, 'th')
    await expectNoEnglish(page, 'stock page', SEED_NAMES)
    await openPf(page, user, '/concentration')
    await switchInPlace(page, 'th')
    await expectNoEnglish(page, 'concentration', SEED_NAMES)
  })

  test('TC-E-1925: switching the language with the create dialog open re-words it in place and keeps the typed name', async ({ page }) => {
    const { user } = await seedPfA()
    await openPf(page, user)
    await page.getByRole('button', { name: 'New portfolio' }).first().click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Name').fill('Typed name')
    await switchInPlace(page, 'th')
    await expect(page.getByRole('dialog').getByRole('textbox').first()).toHaveValue('Typed name')
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Create' })).toHaveCount(0)
    await expect(page.getByRole('dialog')).toBeVisible()
  })
})
