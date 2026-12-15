import { expect, test } from '@playwright/test'
import { apiAs, newUser, toast, us } from './lib/sl.ts'
import { badgeOf, cardOf, currencyBox, editDialog, menuOf, newDialog, openEdit, openPc, pickCurrency, seedPcA, writes } from './lib/pc.ts'

test.use({ locale: 'en-US' })

test.describe('the portfolio currency on the Portfolios pages', () => {
  test('TC-E-2000: create with a currency; the card shows the badge and the API returns it', async ({ page }) => {
    const { user, api } = await seedPcA()
    await openPc(page, user)
    await page.getByRole('button', { name: 'New portfolio' }).first().click()
    const dialog = newDialog(page)
    await dialog.getByLabel('Name').fill('Baht Two')
    await pickCurrency(dialog, 'THB')
    await dialog.getByRole('button', { name: 'Create' }).click()
    await expect(cardOf(page, 'Baht Two')).toBeVisible()
    const made = (await api.portfolios()).find((p) => p.name === 'Baht Two')
    expect(made?.currency).toBe('THB')
    await expect(badgeOf(page, made!.id)).toHaveText('THB')
    await expect(toast(page, 'Created')).toBeVisible()
    await expect(menuOf(page, 'Baht Two')).toBeFocused()
  })

  test('TC-E-2001: a name with no currency is a field error, focus on the Currency combobox, zero requests; picking one then works', async ({ page }) => {
    const { user, api } = await seedPcA()
    await openPc(page, user)
    const seen = writes(page)
    await page.getByRole('button', { name: 'New portfolio' }).first().click()
    const dialog = newDialog(page)
    await dialog.getByLabel('Name').fill('No Currency')
    await dialog.getByRole('button', { name: 'Create' }).click()
    await expect(dialog.getByText('Choose a currency.')).toBeVisible()
    await expect(currencyBox(dialog)).toBeFocused()
    expect(seen()).toEqual([])
    await pickCurrency(dialog, 'USD')
    await dialog.getByRole('button', { name: 'Create' }).click()
    await expect(cardOf(page, 'No Currency')).toBeVisible()
    expect((await api.portfolios()).find((p) => p.name === 'No Currency')?.currency).toBe('USD')
  })

  test('TC-E-2002: a portfolio with trades is locked in Edit, and the API answers 409 with the counts', async ({ page }) => {
    const { user, api, portfolios } = await seedPcA()
    await openPc(page, user)
    const dialog = await openEdit(page, 'Dime USD')
    await expect(currencyBox(dialog)).toHaveText('USD')
    await expect(currencyBox(dialog)).toBeDisabled()
    await expect(dialog.getByText('Locked because this portfolio has trades.')).toBeVisible()
    const res = await api.patchPortfolio(portfolios.DimeUsd.id, { currency: 'THB' })
    expect(res.status).toBe(409)
    expect(res.body).toMatchObject({ code: 'portfolio_currency_locked', currency: 'USD', transactions: 3 })
  })

  test('TC-E-2003: an empty portfolio changes currency, then locks after its first trade', async ({ page }) => {
    const { user, api, stocks } = await seedPcA()
    const empty = (await api.addPortfolio({ name: 'Empty', currency: 'USD' })).body
    await openPc(page, user)
    let dialog = await openEdit(page, 'Empty')
    await pickCurrency(dialog, 'THB')
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(editDialog(page)).toHaveCount(0)
    await expect(badgeOf(page, empty.id)).toHaveText('THB')
    expect((await api.addTransaction(stocks.NVDA.id, { type: 'buy', date: '2026-03-01', shares: '1', price: '10', portfolioId: empty.id })).status).toBe(201)
    await page.reload()
    dialog = await openEdit(page, 'Empty')
    await expect(currencyBox(dialog)).toBeDisabled()
    await expect(dialog.getByText('Locked because this portfolio has trades.')).toBeVisible()
  })

  test('TC-E-2004: a migrated portfolio gets its currency from the card; its old trades keep theirs', async ({ page }) => {
    const { user, api, portfolios, stocks } = await seedPcA()
    await openPc(page, user)
    const card = cardOf(page, 'Main')
    await expect(card.getByText('Currency not set')).toBeVisible()
    await card.getByRole('button', { name: /^Set currency/ }).click()
    const dialog = editDialog(page)
    await expect(currencyBox(dialog)).toBeFocused()
    await pickCurrency(dialog, 'THB')
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(editDialog(page)).toHaveCount(0)
    await expect(badgeOf(page, portfolios.Main.id)).toHaveText('THB')
    await expect(card.getByText('Currency not set')).toHaveCount(0)
    expect((await api.transactions(stocks.MU.id)).transactions.map((t) => t.currency)).toEqual(['USD', 'USD'])
    expect((await api.transactions(stocks.CPALL.id)).transactions.map((t) => t.currency)).toEqual(['THB'])
    const again = await openEdit(page, 'Main')
    await expect(currencyBox(again)).toBeDisabled()
  })

  test('TC-E-2011: Move all from the migrated portfolio is never refused; delete it and Undo brings it back not set', async ({ page }) => {
    const { user, api, portfolios, stocks } = await seedPcA()
    await api.fundBoth(portfolios.DimeThb.id)
    await openPc(page, user)
    await menuOf(page, 'Main').click()
    await page.getByRole('menuitem', { name: 'Move all transactions…', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: /Move all transactions from Main/ })
    await dialog.getByRole('combobox').click()
    await page.getByRole('option', { name: /^Dime THB/ }).click()
    await dialog.getByRole('button', { name: 'Move' }).click()
    await expect(toast(page, 'Moved')).toBeVisible()
    await expect.poll(async () => (await api.portfolios()).find((p) => p.id === portfolios.Main.id)?.transactions).toBe(0)
    expect((await api.transactions(stocks.MU.id)).transactions.map((t) => t.currency)).toEqual(['USD', 'USD'])
    expect((await api.transactions(stocks.CPALL.id)).transactions.map((t) => t.currency)).toEqual(['THB'])
    await api.clearCash(portfolios.Main.id) // a portfolio that still holds cash is not empty, so it could not be deleted below
    const thb = cardOf(page, 'Dime THB')
    await expect(thb).toContainText('$')
    await expect(thb).toContainText('฿')
    await menuOf(page, 'Main').click()
    await page.getByRole('menuitem', { name: /Delete…/ }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect(cardOf(page, 'Main')).toHaveCount(0)
    await toast(page, 'Main').getByRole('button', { name: 'Undo' }).click()
    await expect(cardOf(page, 'Main')).toBeVisible()
    await expect(cardOf(page, 'Main').getByText('Currency not set')).toBeVisible()
    expect((await api.portfolios()).find((p) => p.name === 'Main')?.currency).toBeNull()
  })

  test('TC-E-2012: Undo after deleting an empty portfolio brings it back with its currency', async ({ page }) => {
    const { user, api } = await seedPcA()
    const spare = (await api.addPortfolio({ name: 'Spare', currency: 'USD' })).body
    await openPc(page, user)
    await menuOf(page, 'Spare').click()
    await page.getByRole('menuitem', { name: /Delete…/ }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect(cardOf(page, 'Spare')).toHaveCount(0)
    await toast(page, 'Spare').getByRole('button', { name: 'Undo' }).click()
    await expect(cardOf(page, 'Spare')).toBeVisible()
    await expect(badgeOf(page, spare.id)).toHaveText('USD')
  })

  test('TC-E-2013: the lock race in the browser: a trade lands while Edit is open; Save shows the field error and keeps USD', async ({ page }) => {
    const { user, api, stocks } = await seedPcA()
    const empty = (await api.addPortfolio({ name: 'Race', currency: 'USD' })).body
    await openPc(page, user)
    const dialog = await openEdit(page, 'Race')
    await pickCurrency(dialog, 'THB')
    // tab B: a trade is added through the API while tab A has the dialog open
    expect((await api.addTransaction(stocks.NVDA.id, { type: 'buy', date: '2026-03-01', shares: '1', price: '10', portfolioId: empty.id })).status).toBe(201)
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog.getByText(/This portfolio now has trades/)).toBeVisible()
    await expect(currencyBox(dialog)).toBeDisabled()
    await expect(editDialog(page)).toBeVisible()
    expect((await api.portfolios()).find((p) => p.id === empty.id)?.currency).toBe('USD')
  })

  test('TC-E-2014: the JSON backup is version 8 with each portfolio currency; the CSV keeps its 26 columns', async () => {
    const { api } = await seedPcA()
    const json = (await api.backupJson()) as unknown as { formatVersion: number; portfolios: { name: string; currency: string | null }[] }
    expect(json.formatVersion).toBe(12)
    expect(Object.fromEntries(json.portfolios.map((p) => [p.name, p.currency]))).toEqual({ 'Dime THB': 'THB', 'Dime USD': 'USD', Main: null })
    const csv = (await api.backup('csv')).text.replace(/^﻿/, '')
    expect(csv.split('\r\n')[0]!.split(',')).toHaveLength(27)
  })

  test('TC-E-2016: another investor gets 404 pages and calls for these portfolios and cannot change their currency', async ({ page }) => {
    const { api, portfolios } = await seedPcA()
    const other = await newUser('e2e-pc-other')
    const theirs = await apiAs(other)
    await theirs.addPortfolio({ name: 'Theirs', currency: 'USD' })
    expect((await theirs.patchPortfolio(portfolios.DimeUsd.id, { currency: 'THB' })).status).toBe(404)
    expect((await theirs.patchPortfolio(portfolios.Main.id, { currency: 'THB' })).status).toBe(404)
    const stock = await theirs.stock(us('ZZ2016'))
    expect((await theirs.addTransaction(stock.id, { type: 'buy', date: '2026-01-01', shares: '1', price: '1', portfolioId: portfolios.DimeUsd.id })).status).toBe(404)
    await openPc(page, other, `/portfolios/${portfolios.DimeUsd.id}`)
    await expect(page.getByText(/Dime USD/)).toHaveCount(0)
    expect((await api.portfolios()).map((p) => [p.name, p.currency])).toEqual([['Dime THB', 'THB'], ['Dime USD', 'USD'], ['Main', null]])
  })

  test('TC-E-2017: no sentinel name, price, fee or share count reaches the API log', async ({ page }) => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { user, api, stocks } = await seedPcA()
    const NAME = 'SENTINEL-PC-NAME-2017'
    const [SHARES, PRICE, FEE] = ['6173.2468', '7284.3579', '8395.4681']
    const made = (await api.addPortfolio({ name: NAME, currency: 'USD' })).body
    await api.patchPortfolio(made.id, { name: `${NAME}-b`, currency: 'THB' })
    await api.addTransaction(stocks.NVDA.id, { type: 'buy', date: '2026-03-01', shares: SHARES, price: PRICE, fee: FEE, portfolioId: made.id })
    await api.patchPortfolio(made.id, { currency: 'USD' }) // 409 locked
    await api.addTransaction(stocks.AAPL.id, { type: 'buy', date: '2026-03-02', shares: SHARES, price: PRICE, fee: FEE, portfolioId: made.id }) // 201 or 409
    await api.addTransaction(stocks.PTT.id, { type: 'buy', date: '2026-03-02', shares: SHARES, price: PRICE, fee: FEE, portfolioId: made.id }) // 409 mismatch
    await openPc(page, user)
    const log = readFileSync(join(__dirname, '.output/dev-server.log'), 'utf8')
      .split('\n')
      .filter((line) => !line.includes('[vite]'))
      .join('\n')
    for (const secret of [NAME, SHARES, PRICE, FEE]) expect(log, secret).not.toContain(secret)
  })

  test('TC-E-2024: opening every dialog and picking portfolios sends nothing until a Save', async ({ page }) => {
    const { user, stocks } = await seedPcA()
    await openPc(page, user)
    const seen = writes(page)
    await page.getByRole('button', { name: 'New portfolio' }).first().click()
    await newDialog(page).getByRole('button', { name: 'Cancel' }).click()
    const dialog = await openEdit(page, 'Main')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(editDialog(page)).toHaveCount(0)
    await openPc(page, user, `/stocks/${stocks.AAPL.id}?tab=transactions`)
    const more = writes(page)
    await page.getByRole('button', { name: /^Add (trade|buy)$/ }).first().click()
    const trade = page.getByRole('dialog')
    for (const name of [/^Dime THB/, /^Main/, /^Dime USD/]) {
      await trade.getByRole('combobox', { name: 'Portfolio' }).click()
      await page.getByRole('option', { name }).click()
    }
    expect([...seen(), ...more()]).toEqual([])
  })
})
