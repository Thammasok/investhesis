import { expect, test } from '@playwright/test'
import { toast } from './lib/sl.ts'
import { entryAction, entryCards } from './lib/tl.ts'
import { apiRequests, heading, openSt, panelOf, seedStA, tabOf, tabParam } from './lib/st.ts'

test.use({ locale: 'en-US' })

const historyLength = (page: import('@playwright/test').Page) => page.evaluate(() => history.length)

test.describe('stock detail tabs', () => {
  test('TC-E-2720: Overview by default, with its five cards and none of the other sections', async ({ page }) => {
    const { user, adbe } = await seedStA()
    await openSt(page, user, adbe.id)
    await expect(page.getByRole('tab')).toHaveText(['Overview', 'Transactions', 'CEO history', 'Financials'])
    await expect(tabOf(page, 'Overview')).toHaveAttribute('aria-selected', 'true')
    for (const name of ['Classification', 'Value chains', 'Lists', 'Relations', 'Thesis']) await expect(heading(page, name)).toBeVisible()
    for (const name of ['Position', 'Transactions', 'CEO history', 'Financials']) await expect(heading(page, name)).toBeHidden()
  })

  test('TC-E-2721: a switch writes tab with replace and Overview removes it', async ({ page }) => {
    const { user, adbe } = await seedStA()
    await openSt(page, user, adbe.id)
    const before = await historyLength(page)
    await tabOf(page, 'Transactions').click()
    await expect.poll(() => tabParam(page)).toBe('transactions')
    await tabOf(page, 'CEO history').click()
    await expect.poll(() => tabParam(page)).toBe('ceo')
    await tabOf(page, 'Overview').click()
    await expect.poll(() => tabParam(page)).toBeNull()
    expect(await historyLength(page)).toBe(before)
  })

  test('TC-E-2722: reload and a deep link keep the tab', async ({ page, context }) => {
    const { user, adbe } = await seedStA()
    await openSt(page, user, adbe.id, '?tab=ceo')
    await expect(tabOf(page, 'CEO history')).toHaveAttribute('aria-selected', 'true')
    await page.reload()
    await expect(tabOf(page, 'CEO history')).toHaveAttribute('aria-selected', 'true')
    const other = await context.newPage()
    await other.goto(`/stocks/${adbe.id}?tab=transactions`)
    await expect(tabOf(other, 'Transactions')).toHaveAttribute('aria-selected', 'true')
  })

  test('TC-E-2723: a bad value shows Overview with one note and is not rewritten', async ({ page }) => {
    const { user, adbe } = await seedStA()
    for (const bad of ['dividends', 'CEO']) {
      await openSt(page, user, adbe.id, `?tab=${bad}`)
      await expect(tabOf(page, 'Overview')).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByText(`"${bad}" isn't a section of this page, so Overview is shown.`)).toHaveCount(1)
      expect(tabParam(page)).toBe(bad)
    }
  })

  test('TC-E-2724: a switch sends no API request', async ({ page }) => {
    const { user, adbe } = await seedStA()
    await openSt(page, user, adbe.id)
    const seen = apiRequests(page)
    for (const name of ['Transactions', 'CEO history', 'Financials', 'Overview'] as const) {
      await tabOf(page, name).click()
      await expect(tabOf(page, name)).toHaveAttribute('aria-selected', 'true')
    }
    expect(seen()).toEqual([])
  })

  test('TC-E-2725: the trade table keeps its sort and page across a switch', async ({ page }) => {
    const { user, adbe } = await seedStA()
    await openSt(page, user, adbe.id, '?tab=transactions&tsort=price&tpage=2')
    await expect(page.locator('[data-transaction-menu]:visible')).toHaveCount(5)
    await tabOf(page, 'Overview').click()
    await expect.poll(() => new URL(page.url()).searchParams.get('tpage')).toBe('2')
    await tabOf(page, 'Transactions').click()
    await expect(page.locator('[data-transaction-menu]:visible')).toHaveCount(5)
    const params = new URL(page.url()).searchParams
    expect([params.get('tsort'), params.get('tpage'), params.get('tab')]).toEqual(['price', '2', 'transactions'])
  })

  test('TC-E-2726: an Undo raised on Overview still restores after a switch', async ({ page }) => {
    const { user, adbe, api } = await seedStA()
    await openSt(page, user, adbe.id)
    await expect(entryCards(page)).toHaveCount(3)
    await entryAction(page, 'Delete', 'Actions for Update entry of 12 Nov 2026')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(toast(page, 'Entry deleted')).toBeVisible()
    await tabOf(page, 'CEO history').click()
    await expect(tabOf(page, 'CEO history')).toHaveAttribute('aria-selected', 'true')
    await toast(page, 'Entry deleted').getByRole('button', { name: 'Undo' }).click()
    await expect.poll(async () => (await api.theses(adbe.id)).length).toBe(3)
    await tabOf(page, 'Overview').click()
    await expect(entryCards(page)).toHaveCount(3)
  })

  test('TC-E-2727: the trade dialog opens on Transactions and closes with focus on Add trade', async ({ page }) => {
    const { user, adbe } = await seedStA()
    await openSt(page, user, adbe.id, '?tab=transactions')
    const add = page.getByRole('button', { name: /^Add (trade|buy)$/ }).first()
    await add.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(add).toBeFocused()
    await tabOf(page, 'Overview').click()
    await tabOf(page, 'Transactions').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('TC-E-2728: Delete stock names the thesis entries and relations from every tab', async ({ page }) => {
    const { user, adbe } = await seedStA()
    await openSt(page, user, adbe.id)
    for (const name of ['Overview', 'Transactions', 'CEO history', 'Financials'] as const) {
      await tabOf(page, name).click()
      await expect(tabOf(page, name)).toHaveAttribute('aria-selected', 'true')
      const more = page.getByRole('button', { name: 'More actions' })
      await more.click()
      await page.getByRole('menuitem', { name: /Delete/ }).click()
      const dialog = page.getByRole('alertdialog')
      await expect(dialog).toContainText('3 thesis entries')
      await expect(dialog).toContainText('2 relations')
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await expect(dialog).toHaveCount(0)
      await expect(more).toBeFocused()
    }
  })

  test('TC-E-2744: the address carries only the fixed words, never typed text', async ({ page }) => {
    const { user, adbe } = await seedStA()
    await openSt(page, user, adbe.id)
    await tabOf(page, 'CEO history').click()
    await expect.poll(() => tabParam(page)).toBe('ceo')
    const url = new URL(page.url())
    expect([...url.searchParams.keys()]).toEqual(['tab'])
    expect(url.hash).toBe('')
    expect(await page.title()).not.toMatch(/SENTINEL/)
  })

  test('TC-E-2745: each tab shows its own section and not the others', async ({ page }) => {
    const { user, adbe } = await seedStA()
    const sections = { Overview: 'Classification', Transactions: 'Position', 'CEO history': 'CEO history', Financials: 'Financials' } as const
    await openSt(page, user, adbe.id)
    for (const [tab, own] of Object.entries(sections) as [keyof typeof sections, string][]) {
      await tabOf(page, tab).click()
      await expect(panelOf(page, tab)).toBeVisible()
      await expect(heading(page, own)).toBeVisible()
      for (const [other, name] of Object.entries(sections)) if (other !== tab) await expect(heading(page, name)).toBeHidden()
    }
  })
})
