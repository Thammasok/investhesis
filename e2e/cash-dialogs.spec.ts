import { expect, test, type Locator } from '@playwright/test'
import {
  action,
  addEntry,
  apiRequests,
  balanceOf,
  cashCard,
  confirmStockDelete,
  deleteDialog,
  entryDialog,
  fillEntry,
  localToday,
  logRows,
  menuOfEntry,
  ok,
  openCash,
  rowAction,
  seedCashA,
  submitEntry,
  toastText,
} from './lib/cash.ts'
import { apiAs, newUser, openSignedIn, settled, us, type SavedPortfolio } from './lib/sl.ts'

test.use({ locale: 'en-US' })

/** A signed-in investor with one USD portfolio named Dime (or the currency asked for). */
async function dimeFor(prefix: string, currency: 'USD' | 'THB' = 'USD') {
  const user = await newUser(prefix)
  const api = await apiAs(user)
  const dime = (await ok(api.addPortfolio({ name: 'Dime', currency }))) as SavedPortfolio
  return { user, api, dime }
}

test.describe('cash entries: add, edit, delete, Undo', () => {
  test('TC-E-3203: a deposit is added, edited, deleted and brought back with Undo, and focus follows', async ({ page }) => {
    test.setTimeout(120_000)
    const { user, api, dime } = await dimeFor('e2e-cash-crud')
    await openCash(page, user, dime.id)

    await addEntry(page, 'Deposit', { currency: 'THB', amount: '50000', note: 'Salary' })
    await expect(balanceOf(page, 'THB')).toHaveText('฿50,000.00')
    const created = (await api.cash(dime.id)).entries.find((e) => e.source === 'cash')!
    expect(created).toMatchObject({ note: 'Salary', thb: '50000.0000' })
    await expect(menuOfEntry(page, created.id)).toBeFocused()

    await rowAction(page, created.id, 'Edit')
    const dialog = entryDialog(page)
    await expect(dialog.locator('#cash-amount')).toHaveValue('50000')
    await dialog.locator('#cash-amount').fill('55000')
    await submitEntry(dialog).click()
    await expect(dialog).toHaveCount(0)
    await expect(balanceOf(page, 'THB')).toHaveText('฿55,000.00')
    await expect(menuOfEntry(page, created.id)).toBeFocused()
    expect((await api.cash(dime.id)).entries[0]).toMatchObject({ id: created.id, thb: '55000.0000' })

    await rowAction(page, created.id, 'Delete…')
    await deleteDialog(page).getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(toastText(page, 'Deposit deleted')).toBeVisible()
    await expect(balanceOf(page, 'THB')).toHaveText('฿0.00')
    await expect(cashCard(page).getByText('No cash yet.')).toBeVisible()
    expect((await api.cash(dime.id)).entries).toHaveLength(0)
    // Nothing is left to take focus, so it goes to the heading.
    await expect(page.locator('[data-cash-heading]')).toBeFocused()

    await toastText(page, 'Deposit deleted').getByRole('button', { name: 'Undo' }).click()
    await expect(toastText(page, 'Cash entry restored')).toBeVisible()
    await expect(balanceOf(page, 'THB')).toHaveText('฿55,000.00')
    await expect(menuOfEntry(page, created.id)).toBeFocused()
    const back = (await api.cash(dime.id)).entries
    expect(back).toHaveLength(1)
    expect(back[0]).toMatchObject({ id: created.id, note: 'Salary', thb: '55000.0000' })
  })
})

test.describe('refusals: the balance never goes below zero', () => {
  test('TC-E-3206: a withdrawal past the balance is refused live, sends nothing, and the server refusal of a stale tab reads the same', async ({ page, context }) => {
    test.setTimeout(120_000)
    const { user, api, dime } = await dimeFor('e2e-cash-short', 'THB')
    await ok(api.addCash(dime.id, { kind: 'deposit', date: '2026-11-20', currency: 'THB', amount: '50000' }))
    await openCash(page, user, dime.id)
    const writes = apiRequests(page)

    await action(page, 'Withdraw').click()
    const dialog = entryDialog(page)
    await fillEntry(dialog, { currency: 'THB', amount: '60000' })
    await expect(dialog.locator('#cash-amount-error')).toContainText(/Not enough THB on \d+ \w+ \d{4}: 10,000\.00 short\./)
    await submitEntry(dialog).click()
    await expect(dialog.locator('#cash-amount')).toBeFocused()
    expect(writes().filter((r) => r.startsWith('POST'))).toEqual([])
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toHaveCount(0)

    // A second tab opened on the same log: 40,000 leaves 10,000 in the first, so 20,000 in the second is only refused by the server.
    const other = await context.newPage()
    await openCash(other, user, dime.id)
    await action(other, 'Withdraw').click()
    const dialog2 = entryDialog(other)
    await fillEntry(dialog2, { currency: 'THB', amount: '20000' })
    await expect(dialog2.locator('#cash-amount-error')).toHaveCount(0)

    await addEntry(page, 'Withdraw', { currency: 'THB', amount: '40000' })
    await expect(balanceOf(page, 'THB')).toHaveText('฿10,000.00')

    const sent = apiRequests(other)
    await submitEntry(dialog2).click()
    await expect(dialog2.locator('#cash-amount-error')).toContainText(/Not enough THB on \d+ \w+ \d{4}: 10,000\.00 short\./)
    await expect(dialog2).toBeVisible()
    expect(sent().filter((r) => r.startsWith('POST'))).toEqual([expect.stringContaining(`/portfolios/${dime.id}/cash`)])
    expect((await api.cash(dime.id)).balances.THB).toBe('10000.0000')
  })

  /** Dime with USD 500 free on the day before and a sell of USD 500 at 12:00 today, so the balance today is 500 after 12:00 only. */
  async function sellAtNoon(prefix: string) {
    const { user, api, dime } = await dimeFor(prefix)
    const adbe = await api.stock(us('ADBE', { name: 'Adobe Inc' }))
    await ok(api.addCash(dime.id, { kind: 'deposit', date: '2026-11-20', currency: 'USD', amount: '500' }))
    await ok(api.call('POST', `/stocks/${adbe.id}/transactions`, { type: 'buy', date: '2026-11-21', shares: '1', price: '500', portfolioId: dime.id }))
    await ok(api.call('POST', `/stocks/${adbe.id}/transactions`, { type: 'sell', date: localToday(), time: '12:00', shares: '1', price: '500', portfolioId: dime.id }))
    return { user, api, dime }
  }

  test('TC-E-3207: a withdrawal with no time on the day of a sell is refused, and with a later time it saves', async ({ page }) => {
    test.setTimeout(120_000)
    const { user, api, dime } = await sellAtNoon('e2e-cash-order')
    await openCash(page, user, dime.id)
    await expect(balanceOf(page, 'USD')).toHaveText('$500.00')

    await action(page, 'Withdraw').click()
    const dialog = entryDialog(page)
    await fillEntry(dialog, { currency: 'USD', amount: '500' })
    await expect(dialog.locator('#cash-amount-error')).toContainText('500.00 short')
    await submitEntry(dialog).click()
    await expect(dialog.locator('#cash-amount')).toBeFocused()
    expect((await api.cash(dime.id)).entries.filter((e) => e.source === 'cash')).toHaveLength(1)

    await fillEntry(dialog, { time: '13:00' })
    await expect(dialog.locator('#cash-amount-error')).toHaveCount(0)
    await submitEntry(dialog).click()
    await expect(dialog).toHaveCount(0)
    await expect(balanceOf(page, 'USD')).toHaveText('$0.00')
    expect((await api.cash(dime.id)).entries.filter((e) => e.source === 'cash')).toHaveLength(2)
  })

  // The case wants the second line ("A same-day sell counts only if it has an earlier time.") for a sell at 12:00; the web shows it only
  // for a same-day sell with no time at all (cash-model.ts `sameDaySell`, ux-design.md). Pinned as F-CASH-4, as TC-C-3218 does.
  test.fail('TC-E-3207 [F-CASH-4]: the refusal of a withdrawal with no time shows the second line about an earlier time for a sell at 12:00', async ({ page }) => {
    const { user, dime } = await sellAtNoon('e2e-cash-hint')
    await openCash(page, user, dime.id)
    await action(page, 'Withdraw').click()
    const dialog = entryDialog(page)
    await fillEntry(dialog, { currency: 'USD', amount: '500' })
    await expect(dialog.locator('#cash-amount-error')).toContainText('500.00 short')
    await expect(dialog.locator('#cash-amount-error')).toContainText('A same-day sell counts only if it has an earlier time.', { timeout: 2000 })
  })

  test('TC-E-3213: deleting a deposit that a buy needs is refused with the amount and date, and the entry stays', async ({ page }) => {
    const { user, api, dime } = await dimeFor('e2e-cash-needed')
    const adbe = await api.stock(us('ADBE', { name: 'Adobe Inc' }))
    const deposit = (await ok(api.addCash(dime.id, { kind: 'deposit', date: '2026-12-01', currency: 'USD', amount: '1000' }))).entry
    await ok(api.call('POST', `/stocks/${adbe.id}/transactions`, { type: 'buy', date: '2026-12-10', shares: '1', price: '800', portfolioId: dime.id }))
    await openCash(page, user, dime.id)

    await rowAction(page, deposit.id, 'Delete…')
    const confirm = deleteDialog(page)
    await confirm.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(confirm.getByRole('alert')).toHaveText('Deleting it leaves USD short by 800.00 on 10 Dec 2026.')
    await expect(confirm.getByRole('button')).toHaveText(['Close'])
    await confirm.getByRole('button', { name: 'Close' }).click()
    await expect(confirm).toHaveCount(0)
    expect((await api.cash(dime.id)).entries.some((e) => e.id === deposit.id)).toBe(true)
    await expect(balanceOf(page, 'USD')).toHaveText('$200.00')
  })
})

test.describe('refused deletes on other pages', () => {
  test('TC-E-3214: a portfolio with cash cannot be deleted until its entries are, then it can', async ({ page }) => {
    test.setTimeout(120_000)
    const { user, api, dime } = await dimeFor('e2e-cash-delpf')
    await ok(api.addPortfolio({ name: 'Keep', currency: 'USD' }))
    const deposit = (await ok(api.addCash(dime.id, { kind: 'deposit', date: '2026-11-20', currency: 'USD', amount: '100' }))).entry
    await openSignedIn(page, user, '/portfolios?tab=portfolios')
    await settled(page)
    const deletePortfolio = async () => {
      await page.getByRole('button', { name: 'Actions for Dime', exact: true }).click()
      await page.getByRole('menuitem', { name: /Delete…/ }).click()
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click()
    }
    await deletePortfolio()
    await expect(page.getByRole('alertdialog')).toContainText('This portfolio still has 1 cash entry. Move or delete them first.')
    await page.getByRole('alertdialog').getByRole('button', { name: /^(Close|Cancel)$/ }).first().click()
    expect((await api.portfolios()).map((p) => p.name)).toContain('Dime')

    await ok(api.deleteCash(dime.id, deposit.id))
    await page.reload()
    await settled(page)
    await deletePortfolio()
    await expect(page.getByRole('heading', { level: 2, name: 'Dime', exact: true })).toHaveCount(0)
    await expect.poll(async () => (await api.portfolios()).map((p) => p.name)).not.toContain('Dime')
  })

  test('TC-E-3215: deleting a stock whose sells fund a withdrawal is refused with the stock, portfolio and amount, and Open cash goes to the tab', async ({ page }) => {
    const seed = await seedCashA()
    await openSignedIn(page, seed.user, `/stocks/${seed.stocks.X.id}`)
    await settled(page)
    await confirmStockDelete(page)
    const dialog = page.getByRole('alertdialog')
    await expect(dialog.getByRole('alert')).toHaveText('Deleting XPRO removes its sells, which leaves USD cash in Profit short by 200.00 on 4 Dec 2026. Add cash to Profit first.')
    await expect(dialog.getByRole('button', { name: 'Close' })).toBeVisible()
    await dialog.getByRole('link', { name: 'Open Profit cash' }).click()
    await expect(page).toHaveURL(new RegExp(`/portfolios/${seed.portfolios.Profit.id}\\?tab=cash`))
    await expect(page.getByRole('tab', { name: 'Cash' })).toHaveAttribute('aria-selected', 'true')
    // The stock is still there.
    expect((await seed.api.stocks()).some((s) => s.id === seed.stocks.X.id)).toBe(true)
  })
})

test.describe('two browser tabs', () => {
  test('TC-E-3216: two tabs withdrawing together save exactly one and the log never shows a negative balance', async ({ context, page }) => {
    test.setTimeout(120_000)
    const { user, api, dime } = await dimeFor('e2e-cash-race', 'THB')
    await ok(api.addCash(dime.id, { kind: 'deposit', date: '2026-11-20', currency: 'THB', amount: '100' }))
    const other = await context.newPage()
    const tabs = [page, other]
    const dialogs: Locator[] = []
    for (const p of tabs) {
      await openCash(p, user, dime.id)
      await action(p, 'Withdraw').click()
      const d = entryDialog(p)
      await fillEntry(d, { currency: 'THB', amount: '60' })
      await expect(d.locator('#cash-amount-error')).toHaveCount(0)
      dialogs.push(d)
    }
    await Promise.all(dialogs.map((d) => submitEntry(d).click()))
    // One dialog closes, the other stays with the refusal on Amount.
    await expect.poll(async () => (await dialogs[0]!.count()) + (await dialogs[1]!.count())).toBe(1)
    const loserIsFirst = (await dialogs[0]!.count()) === 1
    const left = loserIsFirst ? dialogs[0]! : dialogs[1]!
    const winner = loserIsFirst ? other : page
    await expect(left.locator('#cash-amount-error')).toContainText('20.00 short')
    const log = await api.cash(dime.id)
    expect(log.entries.filter((e) => e.kind === 'withdrawal')).toHaveLength(1)
    expect(log.balances.THB).toBe('40.0000')
    expect(log.entries.every((e) => !e.balanceThb.startsWith('-') && !e.balanceUsd.startsWith('-'))).toBe(true)
    // The tab that saved shows the withdrawal on top of the deposit, and no balance cell reads below zero.
    await expect(logRows(winner, 'Dime')).toHaveCount(2)
    const balances = await logRows(winner, 'Dime').evaluateAll((els) => els.flatMap((el) => [5, 6].map((i) => el.querySelectorAll('td')[i]?.textContent?.trim() ?? '')))
    expect(balances.filter((b) => /[−-]/.test(b)), balances.join(' | ')).toEqual([])
  })
})
