import { expect, test } from '@playwright/test'
import { HEADERS, csv } from '../apps/api/test/fixtures/imports/build.ts'
import { positionCard } from './lib/ss.ts'
import { openAs, seedHoldingsDataset, stockRow } from './lib/hc.ts'
import {
  chooseTarget,
  fillStockForm,
  h1,
  importButton,
  MOCK_API_ORIGIN,
  openSignedIn,
  pickFile,
  saveStock,
  settled,
  signedInUser,
  summaryLine,
  toast,
  us,
} from './lib/sl.ts'


test.describe('holdings in the stock UI', () => {





  test('TC-E-404: Held column on the stocks and list pages, sort and reload', async ({ page }) => {
    // Arrange
    const { user, core, stocks } = await seedHoldingsDataset()
    await openAs(page, user, '/stocks')

    // Act: sort by Held
    await page.getByRole('button', { name: 'Sort by Held' }).click()
    // The sort is in the address, so the rows follow the router a moment later.
    await expect(page.getByRole('columnheader', { name: /Held/ })).toHaveAttribute('aria-sort', 'descending')

    // Assert: held with larger shares first, AAPL (held, no shares), then not held
    const tickers = async () => (await page.locator('tbody tr td:nth-child(2)').allTextContents()).map((t) => t.trim())
    expect((await tickers()).slice(0, 5)).toEqual(['PTTEP', 'KBANK', 'MSFT', 'NVDA', 'AAPL'])
    for (const [t, shares] of [['NVDA', '10'], ['MSFT', '20'], ['PTTEP', '1,000'], ['KBANK', '100']] as const) {
      await expect(stockRow(page, t)).toContainText('Held')
      await expect(stockRow(page, t)).toContainText(shares)
    }
    await expect(stockRow(page, 'AAPL')).toContainText('Held')
    for (const t of ['JNJ', 'SCB', 'ZZZ']) await expect(stockRow(page, t).getByText('Not held')).toHaveCount(1)
    expect(stocks.AAPL.id).toBeTruthy()

    // Act + Assert: the list page shows the same marker for its three members, and reload keeps the data
    await page.goto(`/lists/${core.id}`)
    await settled(page)
    await expect(page.locator('tbody tr')).toHaveCount(3)
    for (const t of ['NVDA', 'MSFT', 'PTTEP']) await expect(stockRow(page, t)).toContainText('Held')
    await page.reload()
    await expect(stockRow(page, 'NVDA')).toContainText('Held')
  })


  test('TC-E-420: an import in update mode keeps the holding; new stocks are not held', async ({ page }) => {
    // Arrange
    const { api, user } = await signedInUser(page, '')
    const nvda = await api.stock(us('NVDA', { name: 'NVIDIA', style: 'Value', gicsSector: 'Information Technology', holding: { shares: '10', averageCost: '100' } }))
    await openSignedIn(page, user, '/import-export/import')
    await settled(page)
    const file = csv(HEADERS, [
      { ticker: 'NVDA', market: 'US', exchange: 'NASDAQ', name: 'NVIDIA', style: 'Growth' },
      { ticker: 'NEW1', market: 'US', exchange: 'NASDAQ', name: 'New One' },
      { ticker: 'NEW2', market: 'US', exchange: 'NASDAQ', name: 'New Two' },
    ].map((r) => HEADERS.map((h) => (r as Record<string, string>)[h] ?? '')))

    // Act
    await pickFile(page, 'update.csv', file, 'text/csv')
    await page.getByLabel('Update', { exact: true }).check()
    await chooseTarget(page, 'New list…')
    await page.getByLabel('New list name').fill('Imported')
    await importButton(page).click()

    // Assert: summary, API, pages
    await expect(summaryLine(page)).toContainText('2 created · 0 skipped · 1 updated · 0 failed')
    const byTicker = Object.fromEntries((await api.stocks()).map((s) => [s.ticker, s]))
    expect(byTicker['NVDA']).toMatchObject({ style: 'Growth', holding: { shares: '10.0000', averageCost: '100.0000', costCurrency: 'USD' } })
    expect([byTicker['NEW1']?.holding, byTicker['NEW2']?.holding]).toEqual([null, null])
    await page.goto(`/stocks/${nvda.id}?tab=transactions`)
    await expect(positionCard(page)).toContainText('$100')
    await page.goto('/concentration')
    await expect(page.getByRole('combobox', { name: 'Scope' })).toHaveText(/All stocks \(3\)/)
    await page.getByRole('radio', { name: 'Count' }).check()
    await page.getByRole('combobox', { name: 'Scope' }).click()
    await expect(page.getByRole('option', { name: /Held stocks \(1\)/ })).toBeVisible()
  })
})

test.describe('resilience and the mock-mode pair', () => {

  test('TC-E-421: a failed settings save keeps the dialog; a failing settings read is the route error page', async ({ page }) => {
    // Arrange
    const { user, api } = await seedHoldingsDataset()
    await openAs(page, user, '/concentration')
    await page.getByRole('button', { name: 'Settings' }).click()
    const dialog = page.getByRole('dialog', { name: 'Concentration settings' })
    await dialog.getByLabel('Exchange rate, THB per 1 USD').fill('36.25')

    // Act 1: the write fails, then works
    let down = true
    await page.route('**/api/settings', async (route) => {
      if (down && route.request().method() === 'PATCH') await route.abort('connectionfailed')
      else await route.fallback()
    })
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog.getByRole('alert')).toBeVisible()
    await expect(dialog.getByLabel('Exchange rate, THB per 1 USD')).toHaveValue('36.25')
    down = false
    await dialog.getByRole('button', { name: 'Save' }).click()

    // Assert 1
    await expect(toast(page, 'Settings saved')).toBeVisible()
    expect((await api.settings()).usdThbRate).toBe('36.250000')

    // Act 2: the settings read fails
    await page.unroute('**/api/settings')
    await page.route('**/api/settings', (route) => route.abort('connectionfailed'))
    await page.goto('/concentration')

    // Assert 2: the error page with a way back, and no figures
    await expect(h1(page)).toHaveText('Something went wrong')
    await expect(page.getByRole('link', { name: 'Go to stocks' })).toBeVisible()
    await expect(page.getByRole('table')).toHaveCount(0)
  })

  test('TC-E-422: mock-mode smoke: /concentration loads without sign-in, a rate and a holding save and read back', { tag: '@serial' }, async ({ page }) => {
    // Arrange
    const mockWeb = `http://localhost:${process.env.E2E_MOCK_WEB_PORT ?? '5273'}`
    let loads = 0
    page.on('load', () => loads++)

    // Act 1: the page
    await page.goto(`${mockWeb}/concentration`)
    await settled(page)

    // Assert 1: no sign-in redirect
    expect(new URL(page.url()).pathname).toBe('/concentration')
    await expect(h1(page)).toHaveText('Concentration')

    // A buy needs cash since Portfolio Cash: the fixed mock user (it keeps its data across runs) gets a funded USD portfolio.
    const mine = (await fetch(`${MOCK_API_ORIGIN}/portfolios`).then((r) => r.json())) as { items: { id: string; name: string; currency: string | null }[] }
    const usd = mine.items.find((p) => p.currency === 'USD') ?? ((await fetch(`${MOCK_API_ORIGIN}/portfolios`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: `Mock ${Date.now().toString(36)}`, currency: 'USD' }) }).then((r) => r.json())) as { id: string; name: string; currency: string })
    const cash = (await fetch(`${MOCK_API_ORIGIN}/portfolios/${usd.id}/cash`).then((r) => r.json())) as { balances: { USD: string } }
    if (Number(cash.balances.USD) < 1000) await fetch(`${MOCK_API_ORIGIN}/portfolios/${usd.id}/cash`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'deposit', date: '2000-01-01', currency: 'USD', amount: '100000' }) })

    // Act 2: a held stock, then a rate
    const ticker = `MK${Date.now().toString(36).toUpperCase().slice(-6)}`
    await page.goto(`${mockWeb}/stocks/new`)
    await fillStockForm(page, { market: 'US', ticker, exchange: 'NASDAQ', name: 'Mock held' })
    await page.getByRole('checkbox', { name: 'I already hold this stock' }).check()
    await page.getByRole('radio', { name: /I know the trade/ }).check()
    await page.getByLabel('Portfolio').click()
    await page.getByRole('option', { name: new RegExp(`^${usd.name}`) }).click()
    await page.getByLabel('Shares').fill('2')
    await page.getByLabel('Price per share').fill('3')
    await saveStock(page).click()
    await expect(toast(page, `${ticker} added`)).toBeVisible()
    await page.goto(`${mockWeb}/concentration`)
    await settled(page)
    const loadsBefore = loads
    await page.getByRole('button', { name: 'Settings' }).click()
    // The mock user is one fixed user across runs, so the rate is new every time (an unchanged one saves nothing).
    const rate = `36.${String(Date.now() % 100000).padStart(5, '0')}`
    await page.getByLabel('Exchange rate, THB per 1 USD').fill(rate)
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
    await expect(toast(page, 'Settings saved')).toBeVisible()

    // Assert 2: read back from the mock API
    const settings = await fetch(`${MOCK_API_ORIGIN}/settings`).then((r) => r.json() as Promise<{ usdThbRate: string }>)
    expect(settings.usdThbRate).toBe(`${rate}0`)
    const stocks = await fetch(`${MOCK_API_ORIGIN}/stocks`).then((r) => r.json() as Promise<{ items: { ticker: string; holding: unknown }[] }>)
    expect(stocks.items.find((s) => s.ticker === ticker)?.holding).toEqual({ shares: '2.0000', averageCost: '3.0000', costCurrency: 'USD' })
    // global-setup visited the route, so Vite did not re-optimise and reload the page under the test.
    expect(loads).toBe(loadsBefore)
  })
})
