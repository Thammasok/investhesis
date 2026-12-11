import { expect, test } from '@playwright/test'
import { marginsOf } from '../packages/domain/src/index.ts'
import { apiRequests, cellsOf, finPanel, finParams, finTab, finTable, freqBtn, openFin, periodHeaders, rowOf, seedFinA, statementBtn } from './lib/fin.ts'
import { openSt, tabOf, tabParam } from './lib/st.ts'

test.use({ locale: 'en-US' })

const historyLength = (page: import('@playwright/test').Page) => page.evaluate(() => history.length)

test.describe('financials table', () => {
  test('TC-E-2650: the Financials tab is the fourth, writes tab=financials and survives a reload and a second context', async ({ page, browser }) => {
    const { user, adbe } = await seedFinA()
    await openSt(page, user, adbe.id)
    await expect(page.getByRole('tab')).toHaveText(['Overview', 'Transactions', 'CEO history', 'Financials'])
    await tabOf(page, 'Financials' as never).click()
    await expect.poll(() => tabParam(page)).toBe('financials')
    await page.reload()
    await expect(finTab(page)).toHaveAttribute('aria-selected', 'true')
    await expect(finTable(page)).toBeVisible()
    const other = await browser.newPage({ locale: 'en-US' })
    try {
      await openFin(other, user, adbe.id)
      await expect(finTab(other)).toHaveAttribute('aria-selected', 'true')
      await expect(finTable(other)).toBeVisible()
    } finally {
      await other.close()
    }
  })

  test('TC-E-2651: the default view is income annual with TTM first, collapsed, the unit and source line and the margins', async ({ page }) => {
    const { user, adbe } = await seedFinA()
    await openFin(page, user, adbe.id)
    expect((await periodHeaders(page)).slice(1, 6)).toEqual(['TTM', '2025-11-30', '2024-11-30', '2023-11-30', '2022-11-30'])
    const revenue = await cellsOf(rowOf(page, 'Total Revenue'))
    expect(revenue[1]).toBe('25,970,000')
    await expect(finPanel(page).getByText(/USD · in thousands, except per-share and ratio figures · Yahoo Finance, 11 Dec 2026/)).toBeVisible()
    await expect(finPanel(page).getByText('Gross Profit', { exact: true })).toBeVisible()
    await expect(finPanel(page).getByText('Gross margin')).toBeVisible()
    // Collapsed: a child of Total Revenue is not shown.
    await expect(finPanel(page).getByRole('button', { name: 'Collapse all' })).toHaveCount(0)
  })

  test('TC-E-2652: expand, collapse and Expand all; balance quarterly starts at 2026-08-31 and shows Cash at depth 4', async ({ page }) => {
    const { user, adbe } = await seedFinA()
    await openFin(page, user, adbe.id)
    const before = await finPanel(page).getByRole('row').count()
    await finPanel(page).getByRole('button', { name: 'Total Revenue' }).click()
    await expect.poll(() => finPanel(page).getByRole('row').count()).toBeGreaterThan(before)
    await finPanel(page).getByRole('button', { name: 'Total Revenue' }).click()
    await expect.poll(() => finPanel(page).getByRole('row').count()).toBe(before)

    await statementBtn(page, 'Balance sheet').click()
    await freqBtn(page, 'Quarterly').click()
    await expect(freqBtn(page, 'Quarterly')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(async () => (await periodHeaders(page))[1]).toBe('2026-08-31')
    await finPanel(page).getByRole('button', { name: 'Expand all' }).click()
    await expect(finPanel(page).getByText('Cash', { exact: true }).first()).toBeVisible()
    await finPanel(page).getByRole('button', { name: 'Collapse all' }).click()
    await expect(finPanel(page).getByText('Cash', { exact: true })).toHaveCount(0)
  })

  test('TC-E-2653: a switch of tab, statement, frequency or row sends no request and writes with replace', async ({ page }) => {
    const { user, adbe } = await seedFinA()
    await openFin(page, user, adbe.id)
    const seen = apiRequests(page)
    const length = await historyLength(page)
    await tabOf(page, 'Overview').click()
    await finTab(page).click()
    for (const name of ['Balance sheet', 'Cash flow', 'Income statement'] as const) {
      await statementBtn(page, name).click()
      await expect(statementBtn(page, name)).toHaveAttribute('aria-pressed', 'true')
    }
    for (const name of ['Quarterly', 'Annual'] as const) {
      await freqBtn(page, name).click()
      await expect(freqBtn(page, name)).toHaveAttribute('aria-pressed', 'true')
    }
    await finPanel(page).getByRole('button', { name: 'Expand all' }).click()
    await finPanel(page).getByRole('button', { name: 'Collapse all' }).click()
    expect(seen()).toEqual([])
    expect(await historyLength(page)).toBe(length)
    await statementBtn(page, 'Cash flow').click()
    await expect.poll(() => finParams(page).fin).toBe('cashflow')
  })

  test('TC-E-2654: statement, frequency and the open rows are kept across the other tabs', async ({ page }) => {
    const { user, adbe } = await seedFinA()
    await openFin(page, user, adbe.id, '?tab=financials&fin=balance&freq=quarterly')
    await finPanel(page).getByRole('button', { name: 'Expand all' }).click()
    const open = await finPanel(page).getByRole('row').count()
    for (const name of ['Transactions', 'CEO history'] as const) await tabOf(page, name).click()
    await finTab(page).click()
    expect(finParams(page)).toEqual({ tab: 'financials', fin: 'balance', freq: 'quarterly' })
    expect(await finPanel(page).getByRole('row').count()).toBe(open)
    await tabOf(page, 'Overview').click()
    await expect.poll(() => finParams(page)).toEqual({ tab: null, fin: 'balance', freq: 'quarterly' })
  })

  test('TC-E-2655: bad statement and frequency values show one note each inside Financials; a bad tab is the Overview note', async ({ page }) => {
    const { user, adbe } = await seedFinA()
    await openFin(page, user, adbe.id, '?tab=financials&fin=equity&freq=monthly')
    await expect(finPanel(page).getByText(`"equity" isn't a statement, so the income statement is shown.`)).toHaveCount(1)
    await expect(finPanel(page).getByText(`"monthly" isn't a frequency, so annual is shown.`)).toHaveCount(1)
    expect(new URL(page.url()).search).toBe('?tab=financials&fin=equity&freq=monthly')
    await openFin(page, user, adbe.id, '?tab=dividends')
    await expect(tabOf(page, 'Overview')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByText(`"dividends" isn't a section of this page, so Overview is shown.`)).toHaveCount(1)
    expect(new URL(page.url()).search).toBe('?tab=dividends')
  })

  test('TC-E-2656: every margin on screen equals marginsOf over the stored values, annual and quarterly, TTM included', async ({ page }) => {
    const { user, api, adbe } = await seedFinA()
    const read = (await api.financials(adbe.id)) as unknown as { statements: { income: { annual: Block; quarterly: Block } } }
    type Block = { periods: { id: string; ttm: boolean; periodEnd: string | null }[]; values: Record<string, (string | null)[]> }
    await openFin(page, user, adbe.id)
    for (const frequency of ['annual', 'quarterly'] as const) {
      if (frequency === 'quarterly') {
        await freqBtn(page, 'Quarterly').click()
        await expect(freqBtn(page, 'Quarterly')).toHaveAttribute('aria-pressed', 'true')
        await expect.poll(async () => (await periodHeaders(page)).length).toBe(read.statements.income.quarterly.periods.length + 1)
      }
      const block = read.statements.income[frequency]
      const gross = await cellsOf(page.getByRole('row').filter({ hasText: /^Gross margin/ }).first())
      const net = await cellsOf(page.getByRole('row').filter({ hasText: /^Net margin/ }).first())
      expect(gross.length).toBe(block.periods.length + 1)
      block.periods.forEach((_, i) => {
        const values = Object.fromEntries(Object.entries(block.values).map(([k, col]) => [k, col[i] ?? null]))
        const expected = marginsOf(values)
        const show = (v: string | null | undefined) => (v === null || v === undefined ? '--' : `${v} %`)
        expect(gross[i + 1], `${frequency} gross ${i}`).toBe(show(expected.gross))
        expect(net[i + 1], `${frequency} net ${i}`).toBe(show(expected.net))
      })
    }
  })
})
