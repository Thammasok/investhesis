import { expect, test, type Page } from '@playwright/test'
import { action, balanceOf, CASH_STATES, entryDialog, fillEntry, ok, openAddTrade, openCash, openStockTrades, overflowOf, seedCashA, tradeDialogOf } from './lib/cash.ts'
import { switchInPlace } from './lib/i18n.ts'
import { boxOf, columnsButton, headOf, toggleColumn } from './lib/dt.ts'
import { apiAs, newUser, openSignedIn, settled, type SavedPortfolio } from './lib/sl.ts'
import { stateTests } from './lib/state-tests.ts'

test.use({ locale: 'en-US', viewport: { width: 360, height: 740 } })

/** The dialog lies inside the viewport and scrolls nothing sideways inside itself. */
async function fits(page: Page, dialog: ReturnType<Page['locator']>, label: string) {
  const box = (await dialog.boundingBox())!
  const width = page.viewportSize()!.width
  expect(box.x, `${label} starts left of the viewport`).toBeGreaterThanOrEqual(-0.5)
  expect(box.x + box.width, `${label} ends right of the viewport`).toBeLessThanOrEqual(width + 0.5)
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth), `${label} scrolls sideways`).toBeLessThanOrEqual(0)
  expect(await overflowOf(page), `${label}: the page scrolls sideways`).toBeLessThanOrEqual(0)
}

test.describe('the Cash tab at 360 px', () => {
  test('TC-E-3225: the balances stack, the actions wrap, the table scrolls in its own box with Date pinned, and the balance columns start hidden', async ({ page }) => {
    const seed = await seedCashA()
    await openCash(page, seed.user, seed.portfolios.DimeUsd.id)
    const thb = (await balanceOf(page, 'THB').boundingBox())!
    const usd = (await balanceOf(page, 'USD').boundingBox())!
    expect(usd.y, 'USD under THB').toBeGreaterThan(thb.y + thb.height - 1)
    expect(Math.abs(usd.x - thb.x), 'the same left edge').toBeLessThanOrEqual(1)

    const tops = await Promise.all(['Deposit', 'Withdraw', 'Convert', 'Dividend'].map(async (n) => Math.round((await action(page, n as 'Deposit').boundingBox())!.y)))
    expect(new Set(tops).size, `the four actions are on two rows: ${tops.join(', ')}`).toBe(2)
    expect(await overflowOf(page)).toBeLessThanOrEqual(0)

    const box = boxOf(page)
    expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth), 'the table scrolls inside its box').toBeGreaterThan(0)
    const date = headOf(box, 'Date')
    expect(await date.evaluate((el) => getComputedStyle(el).position)).toBe('sticky')
    const before = (await date.boundingBox())!.x
    await box.evaluate((el) => {
      el.scrollLeft = 120
      el.dispatchEvent(new Event('scroll'))
    })
    expect(Math.abs((await date.boundingBox())!.x - before)).toBeLessThanOrEqual(1)
    expect(await overflowOf(page)).toBeLessThanOrEqual(0)

    await expect(headOf(box, 'THB balance')).toHaveCount(0)
    await expect(headOf(box, 'USD balance')).toHaveCount(0)
    await toggleColumn(page, 'THB balance')
    await expect(headOf(box, 'THB balance')).toBeVisible()
    await expect(columnsButton(page)).toBeVisible()
    expect(await overflowOf(page)).toBeLessThanOrEqual(0)
  })

  test('TC-E-3226: every dialog, the trade dialog with a shortfall, the nested dialog and the portfolio cards fit', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedCashA()
    await openCash(page, seed.user, seed.portfolios.DimeUsd.id)
    for (const name of ['Deposit', 'Withdraw', 'Convert', 'Dividend'] as const) {
      await action(page, name).click()
      const dialog = entryDialog(page)
      await expect(dialog).toBeVisible()
      await fits(page, dialog, `${name} dialog`)
      if (name === 'Convert') {
        // The rate's unit text shares the row with the input while there is room, and wraps below it when there is not (Thai).
        await fillEntry(dialog, { amount: '1000', rate: '35' })
        const input = (await dialog.locator('#cash-rate').boundingBox())!
        const unit = (await dialog.getByText('THB per 1 USD').boundingBox())!
        expect(input.width, 'the rate input is not squeezed').toBeGreaterThan(150)
        expect(unit.x + unit.width, 'the unit is inside the viewport').toBeLessThanOrEqual(360)
        await switchInPlace(page, 'th')
        // The dialog's name is Thai now, so find it by role alone (it is the only one open).
        const open = page.getByRole('dialog')
        const thInput = (await open.locator('#cash-rate').boundingBox())!
        const thUnit = (await open.locator('[data-slot="input-group-addon"]').last().boundingBox())!
        expect(thInput.width, 'the Thai rate input is not squeezed').toBeGreaterThan(150)
        expect(thUnit.x + thUnit.width, 'the Thai unit is inside the viewport').toBeLessThanOrEqual(360)
        await fits(page, open, 'Convert dialog in Thai')
        await switchInPlace(page, 'en')
        await expect(dialog).toBeVisible()
      }
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
    }

    await openStockTrades(page, seed.user, seed.stocks.ADBE.id)
    const trade = await openAddTrade(page, 'Lean')
    await trade.getByLabel('Shares').fill('5')
    await trade.getByLabel('Price per share').fill('506')
    await expect(trade.getByText('Not enough USD: 2,219.75 short.')).toBeVisible()
    await fits(page, trade, 'trade dialog with a shortfall')
    await trade.getByRole('button', { name: 'Add cash' }).click()
    const nested = entryDialog(page)
    await expect(nested).toBeVisible()
    await fits(page, nested, 'nested Add cash')
    await page.keyboard.press('Escape')
    await expect(nested).toHaveCount(0)
    await expect(tradeDialogOf(page)).toBeVisible()
  })

  test('TC-E-3226: the Cash line of a portfolio card with large balances wraps after the dot and the cards do not scroll sideways', async ({ page }) => {
    const user = await newUser('e2e-cash-wide')
    const api = await apiAs(user)
    const rich = (await ok(api.addPortfolio({ name: 'Rich', currency: 'USD' }))) as SavedPortfolio
    await ok(api.addCash(rich.id, { kind: 'deposit', date: '2026-11-20', currency: 'THB', amount: '12345678901.23' }))
    await ok(api.addCash(rich.id, { kind: 'deposit', date: '2026-11-20', currency: 'USD', amount: '98765432109.87' }))
    await openSignedIn(page, user, '/portfolios?tab=portfolios')
    await settled(page)
    const line = page.locator('p', { hasText: '฿12,345,678,901.23 · $98,765,432,109.87' })
    await expect(line).toBeVisible()
    expect(await line.evaluate((el) => el.getClientRects().length > 0 && (el.getBoundingClientRect().height > parseFloat(getComputedStyle(el).lineHeight) * 1.5)), 'the Cash line is on two lines').toBe(true)
    const box = (await line.boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(360.5)
    expect(await overflowOf(page)).toBeLessThanOrEqual(0)
  })
})

test.describe('every screen state at 360 px', () => {
  stateTests({
    id: 'TC-E-3244',
    title: 'no sideways page scroll and the dialog inside the viewport at 360 px',
    states: CASH_STATES,
    seed: () => seedCashA(),
    enter: async (page, state, ctx) => {
      await state.run(page, ctx)
    },
    check: async (page, state) => {
      expect(await overflowOf(page), `${state.name} scrolls the page sideways`).toBeLessThanOrEqual(0)
      const dialogs = page.getByRole('dialog').or(page.getByRole('alertdialog'))
      for (let i = 0; i < (await dialogs.count()); i++) {
        const box = (await dialogs.nth(i).boundingBox())!
        expect(box.x, `${state.name} dialog ${i} starts left of the viewport`).toBeGreaterThanOrEqual(-0.5)
        expect(box.x + box.width, `${state.name} dialog ${i} ends right of the viewport`).toBeLessThanOrEqual(360.5)
      }
    },
  })
})
