import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { BackupV12, EXPORT_COLUMNS } from '../packages/domain/src/index.ts'
import { psql } from '../scripts/lib/stack.ts'
import {
  action,
  addEntry,
  apiRequests,
  balanceOf,
  cashCard,
  cashTable,
  logRows,
  menuOfEntry,
  openAddTrade,
  openCash,
  openStockTrades,
  ok,
  rowWith,
  toastText,
} from './lib/cash.ts'
import { seedCashA } from './lib/cash.ts'
import { apiAs, newUser, openSignedIn, settled, us, type SavedPortfolio } from './lib/sl.ts'
import { fillTrade } from './lib/ss.ts'

test.use({ locale: 'en-US' })

test.describe('the Cash tab: fund, convert, trade, dividend, see the log', () => {
  test('TC-E-3200: smoke: fund, convert, buy, sell, dividend, see the log and the card', async ({ page }) => {
    test.setTimeout(150_000)
    const user = await newUser('e2e-cash-smoke')
    const api = await apiAs(user)
    const dime = (await ok(api.addPortfolio({ name: 'Dime', currency: 'USD' }))) as SavedPortfolio
    const adbe = await api.stock(us('ADBE', { name: 'Adobe Inc' }))
    await openCash(page, user, dime.id)

    await addEntry(page, 'Deposit', { currency: 'THB', date: '2026-11-28', amount: '112500' })
    await expect(balanceOf(page, 'THB')).toHaveText('฿112,500.00')
    await addEntry(page, 'Convert', { currency: 'THB', date: '2026-11-30', amount: '100000', rate: '35.2' })
    await expect(balanceOf(page, 'THB')).toHaveText('฿12,500.00')
    await expect(balanceOf(page, 'USD')).toHaveText('$2,840.91')

    await openStockTrades(page, user, adbe.id)
    let dialog = await openAddTrade(page, 'Dime')
    await fillTrade(dialog, { date: '2026-12-01', shares: '5', price: '506' })
    await dialog.getByRole('button', { name: 'Add trade' }).click()
    await expect(toastText(page, 'Buy added')).toBeVisible()
    dialog = await openAddTrade(page, 'Dime')
    await fillTrade(dialog, { type: 'Sell', date: '2026-12-03', shares: '1', price: '520', fee: '1' })
    await dialog.getByRole('button', { name: 'Add trade' }).click()
    await expect(toastText(page, 'Sell added')).toBeVisible()

    await openCash(page, user, dime.id)
    await addEntry(page, 'Dividend', { date: '2026-12-05', stock: 'ADBE', amount: '12.40' })

    const rows = logRows(page, 'Dime')
    await expect(rows).toHaveCount(5)
    const kinds = await rows.evaluateAll((els) => els.map((el) => el.querySelectorAll('td')[1]?.textContent?.trim()))
    expect(kinds).toEqual(['Dividend', 'Sell', 'Buy', 'Convert', 'Deposit'])
    await expect(balanceOf(page, 'THB')).toHaveText('฿12,500.00')
    await expect(balanceOf(page, 'USD')).toHaveText('$842.31')
    const log = await api.cash(dime.id)
    expect(log.balances).toEqual({ THB: '12500.0000', USD: '842.3091' })

    await openSignedIn(page, user, '/portfolios?tab=portfolios')
    await settled(page)
    await expect(page.getByText('฿12,500.00 · $842.31')).toBeVisible()
  })

  test('TC-E-3201: the tab and the page are in the address, survive a reload, and a change sends no request', async ({ page }) => {
    test.setTimeout(150_000)
    const seed = await seedCashA()
    const dime = seed.portfolios.DimeUsd
    // 132 more deposits (small, early) so the log has 137 rows, three pages of 50.
    for (let i = 0; i < 132; i++) await ok(seed.api.addCash(dime.id, { kind: 'deposit', date: '2026-10-01', currency: 'THB', amount: '1' }))
    await openCash(page, seed.user, dime.id)
    await expect(cashTable(page, 'Dime USD')).toBeVisible()
    const requests = apiRequests(page)
    const next = page.getByRole('navigation', { name: /^Pages of Cash entries/ }).getByRole('button', { name: 'Next page' })
    await next.click()
    await expect.poll(() => new URL(page.url()).searchParams.get('cpage')).toBe('2')
    await expect(page.locator('p', { hasText: 'Page 2 of 3' })).toBeVisible()
    await next.click()
    await expect.poll(() => new URL(page.url()).searchParams.get('cpage')).toBe('3')
    await expect(page.locator('p', { hasText: 'Page 3 of 3' })).toBeVisible()
    await expect(logRows(page, 'Dime USD')).toHaveCount(37)
    // Paging and the tabs re-read nothing.
    await page.getByRole('tab', { name: 'Weights' }).click()
    await page.getByRole('tab', { name: 'Cash' }).click()
    expect(requests().filter((r) => r.startsWith('GET /portfolios') || r.startsWith('GET /me'))).toEqual([])

    await page.reload()
    await settled(page)
    await expect(page.locator('p', { hasText: 'Page 3 of 3' })).toBeVisible()
    expect(new URL(page.url()).searchParams.get('tab')).toBe('cash')
    expect(new URL(page.url()).searchParams.get('cpage')).toBe('3')

    await openSignedIn(page, seed.user, `/portfolios/${dime.id}?tab=nonsense`)
    await settled(page)
    await expect(page.getByRole('tab', { name: 'Stocks' })).toHaveAttribute('aria-selected', 'true')
  })

  test('TC-E-3202: a portfolio with no stock still has the Cash tab and the empty state', async ({ page }) => {
    const user = await newUser('e2e-cash-empty')
    const api = await apiAs(user)
    const empty = (await ok(api.addPortfolio({ name: 'Fresh', currency: 'USD' }))) as SavedPortfolio
    await openSignedIn(page, user, `/portfolios/${empty.id}`)
    await settled(page)
    await expect(page.getByRole('tablist').getByRole('tab')).toHaveCount(3)
    await page.getByRole('tab', { name: 'Weights' }).click()
    await expect(page.getByRole('heading', { level: 2, name: 'Weights' })).toBeVisible()
    await page.getByRole('tab', { name: 'Cash' }).click()
    await expect(cashCard(page).getByText('No cash yet. Deposit money to start buying in this portfolio.')).toBeVisible()
    await expect(action(page, 'Deposit')).not.toHaveAttribute('aria-disabled', 'true')
    for (const name of ['Withdraw', 'Convert', 'Dividend'] as const) {
      await expect(action(page, name)).toHaveAttribute('aria-disabled', 'true')
      await expect(action(page, name)).toHaveAttribute('aria-describedby', 'cash-empty-hint')
    }
    await addEntry(page, 'Deposit', { currency: 'USD', amount: '100' })
    for (const name of ['Withdraw', 'Convert', 'Dividend'] as const) await expect(action(page, name)).not.toHaveAttribute('aria-disabled', 'true')
    await expect(balanceOf(page, 'USD')).toHaveText('$100.00')
  })

  test('TC-E-3204: convert in both directions', async ({ page }) => {
    const user = await newUser('e2e-cash-convert')
    const api = await apiAs(user)
    const dime = (await ok(api.addPortfolio({ name: 'Dime', currency: 'USD' }))) as SavedPortfolio
    await ok(api.addCash(dime.id, { kind: 'deposit', date: '2026-11-20', currency: 'THB', amount: '100000' }))
    await openCash(page, user, dime.id)

    await action(page, 'Convert').click()
    const dialog = page.getByRole('dialog', { name: 'Add cash entry' })
    await dialog.locator('#cash-amount').fill('100000')
    await dialog.locator('#cash-rate').fill('35.2')
    await expect(dialog.getByRole('status').or(dialog.locator('output'))).toContainText('You receive $2,840.91')
    await dialog.locator('button[type="submit"]').click()
    await expect(dialog).toHaveCount(0)
    await expect(balanceOf(page, 'THB')).toHaveText('฿0.00')
    await expect(balanceOf(page, 'USD')).toHaveText('$2,840.91')

    await addEntry(page, 'Convert', { currency: 'USD', amount: '1000', rate: '35.4' })
    await expect(rowWith(page, 'Dime', /฿100,000\.00 @ 35\.2/)).toBeVisible()
    await expect(rowWith(page, 'Dime', /\$1,000\.00 @ 35\.4/)).toBeVisible()
    await expect(balanceOf(page, 'USD')).toHaveText('$1,840.91')
    await expect(balanceOf(page, 'THB')).toHaveText('฿35,400.00')
    expect((await api.cash(dime.id)).balances).toEqual({ THB: '35400.0000', USD: '1840.9091' })
  })

  test('TC-E-3205: a dividend adds cash, and a deleted stock reads "Deleted stock" with the balance unchanged', async ({ page }) => {
    const user = await newUser('e2e-cash-div')
    const api = await apiAs(user)
    const dime = (await ok(api.addPortfolio({ name: 'Dime', currency: 'USD' }))) as SavedPortfolio
    const adbe = await api.stock(us('ADBE', { name: 'Adobe Inc' }))
    await ok(api.addCash(dime.id, { kind: 'deposit', date: '2026-11-20', currency: 'USD', amount: '1000' }))
    await ok(api.call('POST', `/stocks/${adbe.id}/transactions`, { type: 'buy', date: '2026-11-25', shares: '1', price: '500', portfolioId: dime.id }))
    await openCash(page, user, dime.id)
    await addEntry(page, 'Dividend', { date: '2026-12-01', stock: 'ADBE', amount: '12.40' })
    await expect(balanceOf(page, 'USD')).toHaveText('$512.40')
    await expect(rowWith(page, 'Dime', /ADBE/).filter({ hasText: '+12.40' })).toBeVisible()

    // Sell out, then delete the stock: its trades go (cash 1000 stays), the dividend stays with no stock.
    await ok(api.call('POST', `/stocks/${adbe.id}/transactions`, { type: 'sell', date: '2026-11-30', shares: '1', price: '500', portfolioId: dime.id }))
    await ok(api.call('DELETE', `/stocks/${adbe.id}`))
    await openCash(page, user, dime.id)
    await expect(rowWith(page, 'Dime', 'Deleted stock')).toBeVisible()
    await expect(balanceOf(page, 'USD')).toHaveText('$1,012.40')
    await expect(logRows(page, 'Dime')).toHaveCount(2)
  })

  test('TC-E-3210: sell proceeds appear as a Sell row linked to the stock, with no menu', async ({ page }) => {
    const user = await newUser('e2e-cash-sell')
    const api = await apiAs(user)
    const dime = (await ok(api.addPortfolio({ name: 'Dime', currency: 'USD' }))) as SavedPortfolio
    const adbe = await api.stock(us('ADBE', { name: 'Adobe Inc' }))
    await ok(api.addCash(dime.id, { kind: 'deposit', date: '2026-11-20', currency: 'USD', amount: '1000' }))
    await ok(api.call('POST', `/stocks/${adbe.id}/transactions`, { type: 'buy', date: '2026-11-25', shares: '1', price: '500', portfolioId: dime.id }))
    await openStockTrades(page, user, adbe.id)
    const dialog = await openAddTrade(page, 'Dime')
    await fillTrade(dialog, { type: 'Sell', date: '2026-12-01', shares: '1', price: '500', fee: '1' })
    await dialog.getByRole('button', { name: 'Add trade' }).click()
    await expect(toastText(page, 'Sell added')).toBeVisible()

    await openCash(page, user, dime.id)
    const sell = rowWith(page, 'Dime', 'Sell')
    await expect(sell).toContainText('+499.00')
    await expect(sell.getByRole('button')).toHaveCount(0)
    await sell.getByRole('link', { name: /ADBE/ }).click()
    await expect(page).toHaveURL(new RegExp(`/stocks/${adbe.id}\\?tab=transactions`))
    await expect(page.getByRole('tab', { name: 'Transactions' })).toHaveAttribute('aria-selected', 'true')
  })
})

test.describe('the backup, the legacy opening deposit and what cash is not', () => {
  test('TC-E-3219: the JSON backup is version 12 with cash entries only, and the CSV is unchanged', async ({ page }) => {
    const seed = await seedCashA()
    await openSignedIn(page, seed.user, '/import-export')
    await settled(page)
    const download = async (name: string) => {
      const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()])
      return readFileSync((await file.path())!).toString('utf8')
    }
    const json = await download('Download JSON')
    const csv = await download('Download CSV')
    const backup = BackupV12.parse(JSON.parse(json))
    expect(backup.formatVersion).toBe(12)
    const dime = seed.portfolios.DimeUsd.id
    const mine = backup.cash.filter((c) => c.portfolioId === dime)
    expect(mine.map((c) => c.kind).sort()).toEqual(['conversion', 'deposit', 'dividend'])
    // Deposits, a conversion and a dividend only: no row of any kind is a trade.
    expect(backup.cash.every((c) => ['deposit', 'withdrawal', 'conversion', 'dividend', 'opening'].includes(c.kind))).toBe(true)
    expect(backup.cash).toHaveLength(8)
    expect(mine.find((c) => c.kind === 'conversion')).toMatchObject({ amount: '100000.0000', rate: '35.200000', amountReceived: '2840.9091', currency: 'THB' })
    expect(csv.split('\r\n')[0]).toBe(`﻿${EXPORT_COLUMNS.join(',')}`)
  })

  test('TC-E-3220: the opening deposit on populated data is the oldest row, italic, and a second run adds nothing', async ({ page }) => {
    const user = await newUser('e2e-cash-open')
    const api = await apiAs(user)
    const a = (await ok(api.addPortfolio({ name: 'Legacy A', currency: 'USD' }))) as SavedPortfolio
    const b = (await ok(api.addPortfolio({ name: 'Legacy B', currency: 'USD' }))) as SavedPortfolio
    const stock = await api.stock(us('LEG', { name: 'Legacy Inc' }))
    const run = (sql: string) => {
      const r = psql(sql)
      if (r.status !== 0) throw new Error(r.err)
    }
    // Trades with no cash behind them, as the old data was: a buy of 100 and a later buy of 50 in A, a buy of 20 then a sell of 30 in B.
    const insert = (portfolio: string, type: string, date: string, shares: string, price: string) =>
      `insert into app.share_transactions (user_id, stock_id, portfolio_id, type, trade_date, shares, price, currency, created_at, updated_at) values ('${user.id}', '${stock.id}', '${portfolio}', '${type}', '${date}', ${shares}, ${price}, 'USD', '2026-01-01', '2026-01-01');`
    run(insert(a.id, 'buy', '2026-01-10', '10', '10') + insert(a.id, 'buy', '2026-02-10', '5', '10') + insert(b.id, 'buy', '2026-01-12', '2', '10') + insert(b.id, 'sell', '2026-01-20', '1', '12'))
    // The migration's own statement, limited to this investor (as scripts/portfolio-cash-migration.test.ts runs it).
    const migration = readFileSync(join(__dirname, '../supabase/migrations/20261215000000_portfolio_cash.sql'), 'utf8')
    const opening = `\\set ON_ERROR_STOP on\n${migration.slice(migration.indexOf('-- Opening deposits')).replace('  from app.share_transactions\n', `  from app.share_transactions where user_id = '${user.id}'\n`)}`
    run(opening)
    const first = (await api.cash(a.id)).entries.filter((e) => e.kind === 'opening').length
    run(opening)
    expect((await api.cash(a.id)).entries.filter((e) => e.kind === 'opening')).toHaveLength(first)
    expect(first).toBe(1)

    for (const [portfolio, name, date] of [[a, 'Legacy A', '10 Jan 2026'], [b, 'Legacy B', '12 Jan 2026']] as const) {
      await openCash(page, user, portfolio.id)
      const rows = logRows(page, name)
      const oldest = rows.last()
      await expect(oldest).toContainText('Opening')
      await expect(oldest).toContainText(date)
      await expect(oldest.getByText('Opening', { exact: true })).toHaveClass(/italic/)
      const negative = await rows.evaluateAll((els) => els.filter((el) => /−/.test(el.querySelectorAll('td')[5]?.textContent ?? '') || /−/.test(el.querySelectorAll('td')[6]?.textContent ?? '')).length)
      expect(negative, 'a balance column below zero').toBe(0)
    }
    expect(await menuOfEntry(page, (await api.cash(b.id)).entries.find((e) => e.kind === 'opening')!.id).count()).toBe(1)
  })

  test('TC-E-3221: cash is not in Weights or the concentration groups', async ({ page }) => {
    const seed = await seedCashA()
    await seed.api.saveSettings({ usdThbRate: '35' })
    const weights = `/portfolios/${seed.portfolios.DimeUsd.id}?tab=weights`
    const snapshot = async () => {
      await openSignedIn(page, seed.user, weights)
      await settled(page)
      await expect(page.getByTestId('ring-centre')).toBeVisible()
      const ring = await page.getByTestId('ring-centre').innerText()
      await openSignedIn(page, seed.user, '/concentration')
      await settled(page)
      const concentration = await page.getByRole('main').last().innerText()
      return { ring, concentration }
    }
    const before = await snapshot()
    await ok(seed.api.addCash(seed.portfolios.DimeUsd.id, { kind: 'deposit', date: '2026-12-06', currency: 'THB', amount: '1000000' }))
    expect(await snapshot()).toEqual(before)
  })
})

test.describe('the 5,000-entry limit', () => {
  test('TC-E-3222: a deposit into a portfolio at 5,000 entries is refused with the limit text and nothing is saved [pending owner R-1]', async ({ page }) => {
    const user = await newUser('e2e-cash-limit')
    const api = await apiAs(user)
    const full = (await ok(api.addPortfolio({ name: 'Full', currency: 'USD' }))) as SavedPortfolio
    const r = psql(`insert into app.cash_entries (user_id, portfolio_id, kind, entry_date, currency, amount, created_at, updated_at)
      select '${user.id}', '${full.id}', 'deposit', date '2025-01-01' + (g % 300), 'USD', 1, '2026-01-01', '2026-01-01' from generate_series(1, 5000) g;`)
    if (r.status !== 0) throw new Error(r.err)
    await openCash(page, user, full.id)
    await action(page, 'Deposit').click()
    const dialog = page.getByRole('dialog', { name: 'Add cash entry' })
    await dialog.locator('#cash-amount').fill('10')
    await dialog.locator('button[type="submit"]').click()
    await expect(dialog.getByRole('alert')).toContainText('A portfolio can hold up to 5000 cash entries.')
    await expect(dialog).toBeVisible()
    const count = psql(`select count(*) from app.cash_entries where portfolio_id = '${full.id}';`)
    expect(count.out.trim()).toContain('5000')
  })
})
