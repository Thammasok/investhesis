import { expect, test, type Page } from '@playwright/test'
import cash from '../apps/web/src/i18n/locales/th/cash.ts'
import portfolios from '../apps/web/src/i18n/locales/th/portfolios.ts'
import { BackupV12 } from '../packages/domain/src/index.ts'
import { balanceOf, cashCard, localToday, ok, seedCashA } from './lib/cash.ts'
import { expectNoEnglish, hasThai, userWithLanguage } from './lib/i18n.ts'
import { openSignedIn, settled, us, type SavedPortfolio, type TestUser } from './lib/sl.ts'

test.use({ locale: 'en-US' })

const ALLOWED = [/Dime|ADBE|Adobe|Inc|Lean|Profit|XPRO|Xpro|Holdings|Empty|F1|PTT|Public|Company/]
type ActionName = keyof typeof cash.actions
const thAction = (page: Page, name: Exclude<ActionName, 'label'>) => cashCard(page).getByRole('group', { name: cash.actions.label }).getByRole('button', { name: cash.actions[name], exact: true })
const dialogOf = (page: Page) => page.getByRole('dialog')
const submit = (page: Page) => dialogOf(page).locator('button[type="submit"]')

async function openThai(page: Page, user: TestUser, path: string) {
  await openSignedIn(page, user, path)
  await settled(page)
  await expect(page.locator('html')).toHaveAttribute('lang', 'th')
}

/** The POST bodies the page sends to the cash route of a portfolio. */
function cashWrites(page: Page): () => { method: string; path: string; body: unknown }[] {
  const seen: { method: string; path: string; body: unknown }[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (r.method() !== 'GET' && /\/api\/portfolios\/[^/]+\/cash/.test(url.pathname)) seen.push({ method: r.method(), path: url.pathname.replace(/^\/api/, ''), body: r.postDataJSON() })
  })
  return () => seen
}

test.describe('Thai', () => {
  test('TC-E-3227: the smoke flow in Thai: every screen is Thai, the dates are Thai, and the requests and the backup carry canonical data', async ({ page }) => {
    test.setTimeout(150_000)
    const { user, api } = await userWithLanguage('th', 'e2e-cash-th')
    const dime = (await ok(api.addPortfolio({ name: 'Dime', currency: 'USD' }))) as SavedPortfolio
    const adbe = await api.stock(us('ADBE', { name: 'Adobe Inc' }))
    const writes = cashWrites(page)
    await openThai(page, user, `/portfolios/${dime.id}?tab=cash`)
    await expect(page.getByRole('heading', { level: 2, name: cash.title, exact: true })).toBeVisible()
    await expect(cashCard(page).getByText(cash.empty)).toBeVisible()
    await expectNoEnglish(page, 'cash tab, empty (Thai)', ALLOWED)

    await thAction(page, 'deposit').click()
    await expect(dialogOf(page)).toBeVisible()
    await dialogOf(page).locator('#cash-amount').fill('112500')
    await dialogOf(page).getByRole('radio', { name: 'THB', exact: true }).click()
    await expectNoEnglish(page, 'deposit dialog (Thai)', ALLOWED)
    await submit(page).click()
    await expect(dialogOf(page)).toHaveCount(0)
    await expect(balanceOf(page, 'THB')).toHaveText('฿112,500.00')

    await thAction(page, 'convert').click()
    await dialogOf(page).locator('#cash-amount').fill('100000')
    await dialogOf(page).locator('#cash-rate').fill('35.2')
    await expect(dialogOf(page).locator('output')).toContainText('$2,840.91')
    await expectNoEnglish(page, 'convert dialog (Thai)', ALLOWED)
    await submit(page).click()
    await expect(dialogOf(page)).toHaveCount(0)

    await ok(api.call('POST', `/stocks/${adbe.id}/transactions`, { type: 'buy', date: localToday(), shares: '5', price: '506', portfolioId: dime.id }))
    await ok(api.call('POST', `/stocks/${adbe.id}/transactions`, { type: 'sell', date: localToday(), shares: '1', price: '520', fee: '1', portfolioId: dime.id }))
    await page.reload()
    await settled(page)
    await thAction(page, 'dividend').click()
    await dialogOf(page).locator('#cash-stock').click()
    await page.getByRole('option', { name: /^ADBE / }).click()
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await dialogOf(page).locator('#cash-amount').fill('12.40')
    await expectNoEnglish(page, 'dividend dialog (Thai)', ALLOWED)
    await submit(page).click()
    await expect(dialogOf(page)).toHaveCount(0)
    await expect(balanceOf(page, 'USD')).toHaveText('$842.31')

    // The log: Thai kinds and Thai dates, ASCII digits, and the Thai screens of the row menu and the delete confirm.
    const table = page.getByRole('table', { name: cash.caption.replace('{{name}}', 'Dime') })
    await expect(table).toBeVisible()
    const text = await table.innerText()
    for (const word of [cash.kind.deposit, cash.kind.conversion, cash.kind.dividend, cash.kind.buy, cash.kind.sell]) expect(text, word).toContain(word)
    expect(text).toMatch(/\d{1,2} [฀-๿.]+ \d{4}/)
    await expectNoEnglish(page, 'cash tab, filled (Thai)', ALLOWED)
    await page.locator('[data-cash-menu]').first().click()
    await expectNoEnglish(page, 'row menu (Thai)', ALLOWED)
    await page.getByRole('menuitem', { name: cash.menu.delete, exact: true }).click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await expectNoEnglish(page, 'delete confirm (Thai)', ALLOWED)
    await page.getByRole('alertdialog').getByRole('button', { name: cash.delete.cancel, exact: true }).click()
    await openThai(page, user, '/portfolios?tab=portfolios')
    await expectNoEnglish(page, 'portfolio cards (Thai)', ALLOWED)
    await expect(page.getByText('฿12,500.00 · $842.31')).toBeVisible()
    // The Overview panel is mounted but hidden and has a Cash column too: read the card's label from the Portfolios panel.
    await expect(page.getByRole('tabpanel', { name: portfolios.tabs.portfolios }).getByText(portfolios.card.cash, { exact: true }).first()).toBeVisible()

    // Canonical data: the requests carry ASCII ISO dates and decimal strings, and the backup is the same as an English run would write.
    const sent = writes().filter((w) => w.method === 'POST')
    expect(sent.map((w) => (w.body as { kind: string }).kind)).toEqual(['deposit', 'conversion', 'dividend'])
    for (const w of sent) expect((w.body as { date: string }).date).toBe(localToday())
    expect(sent[0]!.body).toEqual({ kind: 'deposit', date: localToday(), currency: 'THB', amount: '112500' })
    expect(sent[1]!.body).toEqual({ kind: 'conversion', date: localToday(), from: 'THB', amount: '100000', rate: '35.2' })
    expect(sent[2]!.body).toEqual({ kind: 'dividend', date: localToday(), stockId: adbe.id, amount: '12.40' })
    const backup = BackupV12.parse(await api.backupJson())
    expect(backup.cash.map((c) => [c.kind, c.currency, c.amount, c.rate, c.amountReceived]).sort()).toEqual(
      [
        ['conversion', 'THB', '100000.0000', '35.200000', '2840.9091'],
        ['deposit', 'THB', '112500.0000', null, null],
        ['dividend', 'USD', '12.4000', null, null],
      ].sort(),
    )
  })

  test('TC-E-3228: the live problem, the server refusal, the delete refusal and the nested Add cash are Thai and name the currency and amount', async ({ page, context }) => {
    test.setTimeout(150_000)
    const { user, api } = await userWithLanguage('th', 'e2e-cash-th-err')
    const dime = (await ok(api.addPortfolio({ name: 'Dime', currency: 'THB' }))) as SavedPortfolio
    await ok(api.addCash(dime.id, { kind: 'deposit', date: '2026-11-20', currency: 'THB', amount: '50000' }))
    const named = (text: string, currency: string, amount: string) => {
      expect(hasThai(text), text).toBe(true)
      expect(text, text).toContain(currency)
      expect(text, text).toContain(amount)
    }
    await openThai(page, user, `/portfolios/${dime.id}?tab=cash`)

    // The live problem on Amount.
    await thAction(page, 'withdraw').click()
    await dialogOf(page).getByRole('radio', { name: 'THB', exact: true }).click()
    await dialogOf(page).locator('#cash-amount').fill('60000')
    named(await dialogOf(page).locator('#cash-amount-error').innerText(), 'THB', '10,000.00')
    await expectNoEnglish(page, 'withdraw dialog with the live problem (Thai)', ALLOWED)
    await page.keyboard.press('Escape')

    // The server's refusal in a tab that read the log before another tab spent it.
    const other = await context.newPage()
    await openThai(other, user, `/portfolios/${dime.id}?tab=cash`)
    await thAction(other, 'withdraw').click()
    await dialogOf(other).getByRole('radio', { name: 'THB', exact: true }).click()
    await dialogOf(other).locator('#cash-amount').fill('20000')
    await ok(api.addCash(dime.id, { kind: 'withdrawal', date: '2026-11-21', currency: 'THB', amount: '40000' }))
    await submit(other).click()
    await expect(dialogOf(other).locator('#cash-amount-error')).toBeVisible()
    named(await dialogOf(other).locator('#cash-amount-error').innerText(), 'THB', '10,000.00')
    await other.close()

    // The refused delete and the nested Add cash, on the seeded fixtures.
    const seed = await seedCashA(user)
    await openThai(page, user, `/portfolios/${seed.portfolios.F1.id}?tab=cash`)
    await page.locator(`[data-cash-menu="${seed.f1.deposit.id}"]`).click()
    await page.getByRole('menuitem', { name: cash.menu.delete, exact: true }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: cash.delete.delete, exact: true }).click()
    named(await page.getByRole('alertdialog').getByRole('alert').innerText(), 'USD', '800.00')
    await expectNoEnglish(page, 'delete refused (Thai)', ALLOWED)

    await openThai(page, user, `/stocks/${seed.stocks.ADBE.id}?tab=transactions`)
    await page.getByRole('button', { name: /^(เพิ่มรายการซื้อขาย|เพิ่มรายการซื้อ)$/ }).first().click()
    const trade = dialogOf(page)
    await trade.getByRole('combobox').first().click()
    await page.getByRole('option', { name: /^Lean/ }).click()
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await trade.locator('#tx-shares').fill('5')
    await trade.locator('#tx-price').fill('506')
    const problem = trade.locator('#tx-cash-error')
    await expect(problem).toBeVisible()
    named(await problem.innerText(), 'USD', '2,219.75')
    await expectNoEnglish(page, 'trade dialog with the shortfall (Thai)', ALLOWED)
    await trade.getByRole('button', { name: cash.trade.add, exact: true }).click()
    await expect(page.getByRole('dialog').filter({ has: page.locator('#cash-amount') })).toBeVisible()
    await expectNoEnglish(page, 'nested Add cash (Thai)', ALLOWED)
  })
})
