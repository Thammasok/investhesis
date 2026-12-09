import { expect, test } from '@playwright/test'
import { columnTexts, PREFS_KEY, prefs } from './lib/dt.ts'
import { openPw, seedPwA, tradesCard } from './lib/pw.ts'

test.use({ locale: 'en-US' })

type Row = { stock: { ticker: string } }
const boxOf = (page: import('@playwright/test').Page) => tradesCard(page).locator('[data-slot="data-table"]')
const tickers = (page: import('@playwright/test').Page) => columnTexts(boxOf(page), 1)

test.describe('portfolio trades card', () => {
  test('TC-E-2203: default order, sort, pages and hidden columns in a real browser', async ({ page }) => {
    const { user, portfolios, api } = await seedPwA()
    const id = portfolios.Dime.id
    const served = (await api.call<{ transactions: Row[] }>('GET', `/portfolios/${id}/transactions`)).body.transactions
    expect(served).toHaveLength(53)
    await openPw(page, user, `/portfolios/${id}`)
    await expect(tradesCard(page).getByText('53 trades')).toBeVisible()
    // Default: newest first, exactly the order the API serves (date, time with no time first, then entry order).
    await expect.poll(() => tickers(page)).toEqual(served.slice(0, 50).map((r) => r.stock.ticker))
    expect(new URL(page.url()).search).toBe('')

    const header = (name: string) => tradesCard(page).getByRole('button', { name: `Sort by ${name}` })
    await header('Stock').click()
    await expect.poll(() => new URL(page.url()).search).toBe('?tsort=stock')
    await expect.poll(async () => (await tickers(page))[0]).toBe('AAPL')
    await header('Stock').click()
    await expect.poll(() => new URL(page.url()).search).toBe('?tsort=stock&tdir=desc')
    await tradesCard(page).getByRole('button', { name: 'Next page' }).click()
    await expect.poll(() => new URL(page.url()).search).toBe('?tsort=stock&tdir=desc&tpage=2')
    // A sort goes back to page 1.
    await header('Value').click()
    // The address changes before React renders it: wait for the rendered sort before the next write (as the other specs do).
    await expect(boxOf(page).getByRole('columnheader', { name: /Value/ })).toHaveAttribute('aria-sort', 'descending')
    await expect.poll(() => new URL(page.url()).search).toBe('?tsort=value')
    // The holdings parameters keep their own place.
    await page.getByRole('searchbox').fill('nvda')
    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('nvda')
    expect(new URL(page.url()).searchParams.get('tsort')).toBe('value')

    // Hide Note and Fee: saved under portfolioTrades; Date and Stock cannot be hidden.
    await tradesCard(page).getByRole('button', { name: 'Columns' }).click()
    await page.getByRole('menuitemcheckbox', { name: 'Note', exact: true }).click()
    await page.getByRole('menuitemcheckbox', { name: 'Fee', exact: true }).click()
    await expect(page.getByRole('menuitemcheckbox', { name: 'Date', exact: true })).toHaveCount(0)
    await expect(page.getByRole('menuitemcheckbox', { name: 'Stock', exact: true })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(boxOf(page).getByRole('columnheader', { name: /Note/ })).toHaveCount(0)
    expect((await prefs(page))?.hidden?.['portfolioTrades']).toEqual(expect.arrayContaining(['note', 'fee']))
    expect(await page.evaluate((k) => localStorage.getItem(k), PREFS_KEY)).toContain('portfolioTrades')
  })

  test('TC-E-2203: a bad sort value is ignored with one note and the address is not rewritten', async ({ page }) => {
    const { user, portfolios } = await seedPwA()
    await openPw(page, user, `/portfolios/${portfolios.Dime.id}?tsort=bogus&tpage=0`)
    await expect(tradesCard(page).getByText('53 trades')).toBeVisible()
    expect(new URL(page.url()).search).toBe('?tsort=bogus&tpage=0')
    await expect(page.getByRole('status').filter({ hasText: /sort|page/i }).first()).toBeVisible()
  })

  test('TC-E-2204: the stock link lands on Transactions with the portfolio picked', async ({ page }) => {
    const { user, portfolios, api, stocks } = await seedPwA()
    // NVDA is also traded in a second portfolio, so the stock page offers the picker.
    await api.addTransaction(stocks['NVDA']!.id, { type: 'buy', date: '2026-05-01', shares: '1', price: '1', portfolioId: portfolios.Greenbacks.id })
    await openPw(page, user, `/portfolios/${portfolios.Dime.id}`)
    await tradesCard(page).getByRole('link', { name: 'NVDA' }).first().click()
    await expect(page).toHaveURL(new RegExp(`/stocks/${stocks['NVDA']!.id}#transactions$`))
    const heading = page.getByRole('heading', { name: 'Transactions' })
    await expect(heading).toBeFocused()
    await expect(page.getByRole('combobox', { name: 'Show trades from' })).toContainText('Dime')
  })
})
