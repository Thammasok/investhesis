import { expect, test } from '@playwright/test'
import { fillStockForm, newUser, apiAs, openSignedIn, settled, saveStock } from './lib/sl.ts'
import { positionCard, seedSsA } from './lib/ss.ts'

test.describe('Add stock with a first buy, Edit stock without a holding', () => {
  test('TC-E-1609: a first buy on Add stock', async ({ page }) => {
    const user = await newUser('e2e-ss-form')
    const api = await apiAs(user)
    // A buy needs cash since Portfolio Cash, and the form has no Deposit field until T-006: a funded Main is picked instead.
    const main = (await api.addPortfolio({ name: 'Main', currency: 'USD' })).body
    await api.fund(main.id, 'USD', '100000')
    await openSignedIn(page, user, '/stocks/new')
    await settled(page)
    await fillStockForm(page, { market: 'US', ticker: 'nvda', exchange: 'NASDAQ', name: 'NVIDIA Corporation' })
    await page.getByRole('checkbox', { name: 'I already hold this stock' }).check()
    await page.getByRole('radio', { name: /I know the trade/ }).check()
    await page.getByLabel('Portfolio').click()
    await page.getByRole('option', { name: /^Main/ }).click()
    await page.getByLabel('Shares').fill('12.5')
    await page.getByLabel('Price per share').fill('80')
    await saveStock(page).click()
    await expect(page).toHaveURL(/\/stocks\/[0-9a-f-]+$/)
    await page.getByRole('tab', { name: 'Transactions' }).click()
    await expect(positionCard(page)).toContainText('$1,000.00')
    const saved = (await api.stocks()).find((s) => s.ticker === 'NVDA')!
    expect(saved.holding).toEqual({ shares: '12.5000', averageCost: '80.0000', costCurrency: 'USD' })
    expect((await api.transactions(saved.id)).transactions).toHaveLength(1)
  })

  test('TC-E-1610: held with no amount, and unticked', async ({ page }) => {
    const user = await newUser('e2e-ss-form')
    const api = await apiAs(user)
    await openSignedIn(page, user, '/stocks/new')
    await settled(page)
    await fillStockForm(page, { market: 'TH', ticker: 'pttep', exchange: 'SET', name: 'PTTEP' })
    await page.getByRole('checkbox', { name: 'I already hold this stock' }).check()
    await page.getByRole('radio', { name: /Amount not recorded/ }).check()
    await saveStock(page).click()
    await expect(page).toHaveURL(/\/stocks\/[0-9a-f-]+$/)
    await page.getByRole('tab', { name: 'Transactions' }).click()
    await expect(positionCard(page)).toContainText('Held · amount not recorded')
    expect((await api.stocks()).find((s) => s.ticker === 'PTTEP')?.holding).toEqual({ shares: null, averageCost: null, costCurrency: 'THB' })
  })

  test('TC-E-1611: a bad first buy shows field errors and creates nothing', async ({ page }) => {
    const user = await newUser('e2e-ss-form')
    const api = await apiAs(user)
    await openSignedIn(page, user, '/stocks/new')
    await settled(page)
    await fillStockForm(page, { market: 'US', ticker: 'bad', exchange: 'NASDAQ', name: 'Bad Inc' })
    await page.getByRole('checkbox', { name: 'I already hold this stock' }).check()
    await page.getByRole('radio', { name: /I know the trade/ }).check()
    await saveStock(page).click()
    await expect(page.getByLabel('Shares')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByLabel('Shares')).toBeFocused()
    expect(await api.stocks()).toHaveLength(0)
  })

  test('TC-E-1612: Edit stock has no holding card, and its link opens the Position card', async ({ page }) => {
    const { user, api, stocks } = await seedSsA()
    await openSignedIn(page, user, `/stocks/${stocks.AAPL.id}/edit`)
    await settled(page)
    await expect(page.getByText('Shares are now tracked as trades.')).toBeVisible()
    await expect(page.getByLabel('Average cost')).toHaveCount(0)
    await page.getByRole('link', { name: /Position/ }).click()
    await expect(page).toHaveURL(new RegExp(`/stocks/${stocks.AAPL.id}\\?tab=transactions#position$`))
    await expect(page.getByRole('heading', { name: 'Position', exact: true }).first()).toBeFocused()
    expect((await api.transactions(stocks.AAPL.id)).transactions).toHaveLength(3)
  })

  test('TC-E-1613: deleting a stock removes its log, and a re-added stock starts empty', async ({ page }) => {
    const { user, api, stocks } = await seedSsA()
    await api.deleteStock(stocks.AAPL.id)
    const again = await api.stock({ ticker: 'AAPL', market: 'US', exchange: 'NASDAQ', name: 'Apple again' })
    expect(again.holding).toBeNull()
    expect((await api.transactions(again.id)).transactions).toEqual([])
    await openSignedIn(page, user, `/stocks/${again.id}?tab=transactions`)
    await expect(positionCard(page)).toContainText('Not held.')
  })
})
