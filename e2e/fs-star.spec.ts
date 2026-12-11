import { expect, test } from '@playwright/test'
import { openFs, seedFsA, setFavorite, starOf } from './lib/fs.ts'
import { h1, toast } from './lib/sl.ts'

test.describe('favorite stars', () => {
  test('TC-E-1770: a press fills the star at once and it stays after a reload', async ({ page }) => {
    const { user, api, stocks } = await seedFsA()
    await openFs(page, user)
    await expect(starOf(page, 'AAPL')).toHaveAttribute('aria-pressed', 'false')
    await starOf(page, 'AAPL').click()
    await expect(starOf(page, 'AAPL')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(async () => (await api.getStock(stocks.AAPL.id))['favorite']).toBe(true)
    await page.reload()
    await expect(starOf(page, 'AAPL')).toHaveAttribute('aria-pressed', 'true')
  })

  test('TC-E-1771: one PUT and no re-read of the stocks or /me', async ({ page }) => {
    const { user } = await seedFsA()
    await openFs(page, user)
    const log: string[] = []
    page.on('request', (r) => log.push(`${r.method()} ${new URL(r.url()).pathname}`))
    await starOf(page, 'AAPL').click()
    await expect.poll(() => log.filter((l) => l.startsWith('PUT ')).length).toBe(1)
    await page.waitForTimeout(500)
    expect(log.filter((l) => /^GET .*\/(stocks|me)$/.test(l))).toEqual([])
  })

  test('TC-E-1773: a failed save reverts the star, then Retry saves it', async ({ page }) => {
    const { user, api, stocks } = await seedFsA()
    await openFs(page, user)
    let failed = false
    await page.route('**/stocks/*/favorite', async (route) => {
      if (!failed) {
        failed = true
        await route.fulfill({ status: 500, contentType: 'application/problem+json', body: JSON.stringify({ code: 'internal', status: 500 }) })
      } else await route.continue()
    })
    await starOf(page, 'AAPL').click()
    await expect(toast(page, "Couldn't save the star for AAPL.")).toBeVisible()
    await expect(starOf(page, 'AAPL')).toHaveAttribute('aria-pressed', 'false')
    await toast(page, 'AAPL').getByRole('button', { name: 'Retry' }).click()
    await expect(starOf(page, 'AAPL')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(async () => (await api.getStock(stocks.AAPL.id))['favorite']).toBe(true)
  })

  test('TC-E-1776: the stock page header has the star, and the row follows', async ({ page }) => {
    const { user, api, stocks } = await seedFsA()
    await openFs(page, user, `/stocks/${stocks.AAPL.id}`)
    await starOf(page, 'AAPL').click()
    await expect(starOf(page, 'AAPL')).toHaveAttribute('aria-pressed', 'true')
    // The pressed star is the request in flight; a full load now would cancel it, so wait until it is saved.
    await expect.poll(async () => (await api.getStock(stocks.AAPL.id))['favorite']).toBe(true)
    await page.goto('/stocks')
    await expect(starOf(page, 'AAPL')).toHaveAttribute('aria-pressed', 'true')
  })

  test('TC-E-1778: the Favorites sidebar entry shows only starred stocks and is the active entry', async ({ page }) => {
    const { user } = await seedFsA()
    await openFs(page, user)
    const nav = page.getByRole('navigation', { name: 'Main' })
    await nav.getByRole('link', { name: 'Favorites' }).click()
    await expect(page).toHaveURL(/\/stocks\?favorite=yes$/)
    await expect(page.getByRole('row')).toHaveCount(3) // header and two rows
    await expect(nav.getByRole('link', { name: 'Favorites' })).toHaveAttribute('aria-current', 'page')
    await expect(nav.getByRole('link', { name: 'Stocks' })).not.toHaveAttribute('aria-current', 'page')
  })

  test('TC-E-1779: unstarring in the Favorites view moves focus, and the last one gives the empty card', async ({ page }) => {
    const { user } = await seedFsA()
    await openFs(page, user, '/stocks?favorite=yes')
    await starOf(page, 'MSFT').click()
    await expect(starOf(page, 'NVDA')).toBeFocused()
    await starOf(page, 'NVDA').click()
    await expect(page.getByRole('heading', { level: 2, name: 'No favorites yet' })).toBeVisible()
    await expect(h1(page)).toBeFocused()
  })

  test('TC-E-1780: the star column sorts favorites first', async ({ page }) => {
    const { user, api, stocks } = await seedFsA()
    await setFavorite(api, stocks.NVDA.id, false)
    await openFs(page, user, '/stocks?sort=favorite&dir=asc')
    const tickers = await page.getByRole('row').evaluateAll((rows) => rows.slice(1).map((r) => r.querySelectorAll('td')[1]?.textContent))
    expect(tickers).toEqual(['MSFT', 'AAPL', 'JNJ', 'NVDA'])
  })
})
