import { expect, test } from '@playwright/test'
import { finPanel, nextStep, openFin, periodMenu, pickPeriodDate, rowOf, seedFinA, seedFinB } from './lib/fin.ts'
import { tabOf } from './lib/st.ts'
import { type apiAs } from './lib/sl.ts'

test.use({ locale: 'en-US' })

type BackupPeriod = { id: string; statement: string; frequency: string; ttm: boolean; periodEnd: string | null; values: Record<string, { value: string; source: string }>; fiscalLabel: string | null }
const backupPeriods = async (api: Awaited<ReturnType<typeof apiAs>>) => ((await api.backupJson()) as unknown as { financials: { periods: BackupPeriod[] } }).financials.periods
const dialog = (page: import('@playwright/test').Page, name: string) => page.getByRole('dialog', { name })
const INCOME_2025 = '2025-11-30 annual income statement'

test.describe('financials periods', () => {
  test('TC-E-2657: add a period by hand from the empty card, a taken date is refused, TTM can be added once', async ({ page }) => {
    const { user, api, adbe } = await seedFinB()
    await openFin(page, user, adbe.id)
    await finPanel(page).getByRole('button', { name: 'Add period' }).first().click()
    const add = dialog(page, 'Add period')
    await pickPeriodDate(add, '2025-11-30')
    await add.getByLabel('Label').fill('FY25')
    await nextStep(add)
    await add.getByLabel('Total Revenue', { exact: true }).fill('23769000000')
    await add.getByLabel('Gross Profit', { exact: true }).fill('21218000000')
    await add.getByRole('button', { name: 'Add period' }).click()
    await expect(add).toBeHidden()
    await expect(rowOf(page, 'Total Revenue')).toContainText('23,769,000')
    await expect(finPanel(page).getByText('89.3 %').first()).toBeVisible()

    await finPanel(page).getByRole('button', { name: 'Add period' }).first().click()
    await pickPeriodDate(add, '2025-11-30')
    await add.getByRole('button', { name: 'Next' }).click()
    await expect(add.getByText('2025-11-30 is already there. Edit it instead.')).toBeVisible()
    await add.getByRole('radio', { name: 'TTM' }).click()
    await nextStep(add)
    await add.getByLabel('Total Revenue', { exact: true }).fill('1000')
    await add.getByRole('button', { name: 'Add period' }).click()
    await expect(add).toBeHidden()
    await expect(finPanel(page).getByRole('columnheader', { name: 'TTM' })).toBeVisible()
    await finPanel(page).getByRole('button', { name: 'Add period' }).first().click()
    await expect(add.getByRole('radio', { name: 'TTM' })).toBeDisabled()

    const rows = (await backupPeriods(api)).filter((p) => p.statement === 'income' && p.frequency === 'annual')
    const dated = rows.find((p) => p.periodEnd === '2025-11-30')!
    expect(dated.values['totalRevenue']).toEqual({ value: '23769000000', source: 'manual' })
    expect(dated.fiscalLabel).toBe('FY25')
    expect(rows.filter((p) => p.ttm)).toHaveLength(1)
  })

  test('TC-E-2658: edit a period changes one value and clears another; a save with no change sends nothing', async ({ page }) => {
    const { user, api, adbe } = await seedFinA()
    await openFin(page, user, adbe.id)
    await periodMenu(page, INCOME_2025).click()
    await page.getByRole('menuitem', { name: 'Edit period' }).click()
    const edit = dialog(page, 'Edit period')
    await edit.getByRole('searchbox', { name: 'Find a line item' }).fill('revenue')
    await edit.getByLabel('Total Revenue', { exact: true }).fill('23769000001')
    await edit.getByLabel('Cost of Revenue', { exact: true }).fill('')
    await edit.getByRole('button', { name: 'Save' }).click()
    await expect(edit).toBeHidden()
    await expect(rowOf(page, 'Total Revenue')).toContainText('23,769,000')
    const income = (await backupPeriods(api)).find((p) => p.statement === 'income' && p.periodEnd === '2025-11-30' && p.frequency === 'annual')!
    expect(income.values['totalRevenue']).toEqual({ value: '23769000001', source: 'manual' })
    expect(income.values['costOfRevenue']).toBeUndefined()

    const patches: string[] = []
    page.on('request', (r) => r.method() === 'PATCH' && patches.push(r.url()))
    await periodMenu(page, INCOME_2025).click()
    await page.getByRole('menuitem', { name: 'Edit period' }).click()
    await edit.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('No changes to save')).toBeVisible()
    expect(patches).toEqual([])
  })

  test('TC-E-2659: the 41st annual period is refused with the limit message, a TTM still saves', async ({ page }) => {
    const { user, api, adbe } = await seedFinB()
    for (let i = 0; i < 40; i++) {
      const r = await api.addPeriod(adbe.id, { statement: 'income', frequency: 'annual', ttm: false, periodEnd: `${1960 + i}-12-31`, currency: 'USD', values: { totalRevenue: '1' } })
      expect(r.status).toBe(201)
    }
    await openFin(page, user, adbe.id)
    await finPanel(page).getByRole('button', { name: 'Add period' }).first().click()
    const add = dialog(page, 'Add period')
    await pickPeriodDate(add, '2020-12-31')
    await nextStep(add)
    await add.getByLabel('Total Revenue', { exact: true }).fill('1')
    await add.getByRole('button', { name: 'Add period' }).click()
    await expect(add.getByText('This statement has reached its limit of periods.')).toBeVisible()
    await add.getByRole('button', { name: 'Back' }).click()
    await add.getByRole('radio', { name: 'TTM' }).click()
    await nextStep(add)
    await add.getByRole('button', { name: 'Add period' }).click()
    await expect(add).toBeHidden()
    await expect(finPanel(page).getByRole('columnheader', { name: 'TTM' })).toBeVisible()
  })

  test('TC-E-2660: Undo within five seconds restores the period exactly; after the window the delete stays', async ({ page }) => {
    const { user, api, adbe } = await seedFinA()
    const before = await api.financials(adbe.id)
    await openFin(page, user, adbe.id)
    await periodMenu(page, INCOME_2025).click()
    await page.getByRole('menuitem', { name: 'Delete period' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    const toast = page.getByText('Period deleted')
    await expect(toast).toBeVisible()
    await expect(finPanel(page).getByRole('columnheader', { name: '2025-11-30' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(finPanel(page).getByRole('columnheader', { name: '2025-11-30' })).toBeVisible()
    const after = await api.financials(adbe.id)
    const strip = (r: unknown) => JSON.parse(JSON.stringify(r, (k, v) => (['id', 'createdAt', 'updatedAt'].includes(k) ? undefined : v)))
    expect(strip(after)).toEqual(strip(before))

    await periodMenu(page, 'TTM annual income statement').click()
    await page.getByRole('menuitem', { name: 'Delete period' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect(page.getByText('Period deleted')).toBeVisible()
    await page.waitForTimeout(5600)
    await expect(page.getByText('Period deleted')).toHaveCount(0)
    await expect(finPanel(page).getByRole('columnheader', { name: 'TTM' })).toHaveCount(0)
    const ttm = (await backupPeriods(api)).filter((p) => p.statement === 'income' && p.frequency === 'annual' && p.ttm)
    expect(ttm).toHaveLength(0)
  })

  test('TC-E-2661: Undo pressed after switching to Overview restores the period and moves no focus into the hidden panel', async ({ page }) => {
    const { user, adbe } = await seedFinA()
    await openFin(page, user, adbe.id)
    await periodMenu(page, INCOME_2025).click()
    await page.getByRole('menuitem', { name: 'Delete period' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect(page.getByText('Period deleted')).toBeVisible()
    await tabOf(page, 'Overview').click()
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(page.getByText('Period restored')).toBeVisible()
    const hiddenFocus = await page.evaluate(() => document.activeElement?.closest('[role="tabpanel"]')?.getAttribute('data-state'))
    expect(hiddenFocus).not.toBe('inactive')
    await page.getByRole('tab', { name: 'Financials' }).click()
    await expect(finPanel(page).getByRole('columnheader', { name: '2025-11-30' })).toBeVisible()
  })

  test('TC-E-2674: the same date added from two windows gives one 201 and one 409 in the dialog; both converge after a reload', async ({ page, browser }) => {
    const { user, adbe } = await seedFinB()
    const other = await browser.newPage({ locale: 'en-US' })
    try {
      await openFin(page, user, adbe.id)
      await openFin(other, user, adbe.id)
      const open = async (p: typeof page) => {
        await finPanel(p).getByRole('button', { name: 'Add period' }).first().click()
        const d = dialog(p, 'Add period')
        await pickPeriodDate(d, '2024-11-30')
        await nextStep(d)
        await d.getByLabel('Total Revenue', { exact: true }).fill('5')
        return d
      }
      const [a, b] = [await open(page), await open(other)]
      await a.getByRole('button', { name: 'Add period' }).click()
      await expect(a).toBeHidden()
      await b.getByRole('button', { name: 'Add period' }).click()
      await expect(b.getByText(/already there/)).toBeVisible()
      await expect(other.getByRole('heading', { name: /error/i })).toHaveCount(0)
      await other.keyboard.press('Escape')
      await other.reload()
      await page.reload()
      await expect(finPanel(other).getByRole('columnheader', { name: '2024-11-30' })).toBeVisible()
      await expect(finPanel(page).getByRole('columnheader', { name: '2024-11-30' })).toBeVisible()
    } finally {
      await other.close()
    }
  })
})
