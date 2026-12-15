import { expect, test } from '@playwright/test'
import { apiAs, newUser, toast, us } from './lib/sl.ts'
import { pickDate, openStock, runMigrationInsert, seedLegacyHolding, tradeDialog, transactionsCard, positionCard, rowMenu } from './lib/ss.ts'

test.describe('the holdings migration, seen from the browser', () => {
  test('TC-E-1620: an opening balance appears for a holding with amounts only', async ({ page }) => {
    const user = await newUser('e2e-ss-mig')
    const api = await apiAs(user)
    const [full, unknown, partial] = [await api.stock(us('FULL')), await api.stock(us('UNKN')), await api.stock(us('PART'))]
    seedLegacyHolding(user.id, full.id, '7351.2468', '9182.7364')
    seedLegacyHolding(user.id, unknown.id, null, null)
    seedLegacyHolding(user.id, partial.id, '5', null)
    runMigrationInsert(user.id)
    await openStock(page, user, full.id)
    await expect(transactionsCard(page)).toContainText('Opening balance')
    await expect(positionCard(page)).toContainText('$9,182.7364')
    const log = (await api.transactions(full.id)).transactions
    expect(log).toHaveLength(1)
    expect(log[0]).toMatchObject({ type: 'buy', shares: '7351.2468', price: '9182.7364', fee: null, time: null, openingBalance: true })
    expect((await api.transactions(unknown.id)).transactions).toEqual([])
    expect((await api.transactions(partial.id)).transactions).toEqual([])
  })

  test('TC-E-1621: a second and third run change nothing', async () => {
    const user = await newUser('e2e-ss-mig')
    const api = await apiAs(user)
    const s = await api.stock(us('IDEM'))
    seedLegacyHolding(user.id, s.id, '10', '100')
    runMigrationInsert(user.id)
    const first = (await api.transactions(s.id)).transactions
    runMigrationInsert(user.id)
    runMigrationInsert(user.id)
    expect((await api.transactions(s.id)).transactions).toEqual(first)
  })

  test('TC-E-1622: an opening balance can be edited, deleted and restored', async ({ page }) => {
    const user = await newUser('e2e-ss-mig')
    const api = await apiAs(user)
    const s = await api.stock(us('OPEN'))
    seedLegacyHolding(user.id, s.id, '10', '100')
    runMigrationInsert(user.id)
    // The cash migration adds an opening deposit for such a portfolio; the SQL helper above does not, so it is funded here.
    await api.fund((await api.portfolios())[0]!.id, 'USD', '100000')
    const entry = (await api.transactions(s.id)).transactions[0]!
    await openStock(page, user, s.id)
    await rowMenu(page, entry.id).first().click()
    await page.getByRole('menuitem', { name: 'Edit' }).click()
    await pickDate(tradeDialog(page), '2026-01-02')
    await tradeDialog(page).getByRole('button', { name: 'Save changes' }).click()
    await expect(tradeDialog(page)).toBeHidden()
    await rowMenu(page, entry.id).first().click()
    await page.getByRole('menuitem', { name: 'Delete…' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect(toast(page, 'Trade deleted')).toBeVisible()
    await toast(page, 'Trade deleted').getByRole('button', { name: 'Undo' }).click()
    await expect(toast(page, 'Trade restored')).toBeVisible()
    await expect.poll(async () => (await api.transactions(s.id)).transactions[0]).toMatchObject({ id: entry.id, openingBalance: true, date: '2026-01-02' })
  })

  test('TC-E-1623: concentration equals the pre-upgrade value', async () => {
    const user = await newUser('e2e-ss-mig')
    const api = await apiAs(user)
    const a = await api.stock(us('CONA', { gicsSector: 'Energy' }))
    const b = await api.stock(us('CONB', { gicsSector: 'Financials' }))
    seedLegacyHolding(user.id, a.id, '10', '100')
    seedLegacyHolding(user.id, b.id, '20', '50')
    const before = (await api.stocks()).map((s) => s.holding)
    runMigrationInsert(user.id)
    expect((await api.stocks()).map((s) => s.holding)).toEqual(before)
  })
})
