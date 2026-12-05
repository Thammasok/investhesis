import { expect, test, type Page } from '@playwright/test'
import { NVIDIA_PASTE } from '../packages/domain/src/nvidia-paste.fixture.ts'
import { th } from './lib/sl.ts'
import { dialogOf, openStock, pasteButton, relationsHeading, seedBare, seedSrA, section, toastOf, ZONE, type SrSeed } from './lib/sr.ts'

test.use({ timezoneId: ZONE, locale: 'en-US' })

/** The dialog is named by its step title ("Paste relations", then "Check N entries"). */
const pasteDialog = (page: Page) => page.getByRole('dialog').filter({ hasText: /Paste relations|Check \d+ entries/ })

async function previewOf(page: Page, text: string) {
  await pasteButton(page).click()
  const d = pasteDialog(page)
  await d.getByLabel('JSON').fill(text)
  await d.getByRole('button', { name: 'Preview' }).click()
  await expect(d.getByRole('heading', { name: /^Check \d+ entries$/ })).toBeVisible()
  return d
}
const rowOf = (page: Page, name: string) => pasteDialog(page).getByRole('group', { name: new RegExp(`^${name}`) })
const counts = async (seed: SrSeed) => ({ companies: (await seed.rel.companies()).length, relations: (await seed.rel.all()).relations.length })

test.describe('the paste', () => {
  test('TC-E-1508: paste the owner NVIDIA block end to end (UC-307)', async ({ page }) => {
    const seed = await seedSrA()
    await openStock(page, seed)
    const nvda = seed.stocks['NVDA']!.id
    const reads = await seed.rel.read(nvda)
    const before = { ...(await counts(seed)), nvda: reads.relations.length }
    const d = await previewOf(page, NVIDIA_PASTE)
    await expect(d.getByRole('heading', { name: 'Check 22 entries' })).toBeVisible()
    expect({ ...(await counts(seed)), nvda: (await seed.rel.read(nvda)).relations.length }).toEqual(before)
    await expect(rowOf(page, 'TSMC')).toContainText('Already recorded')
    await expect(rowOf(page, 'Microsoft')).toContainText('Already recorded')
    await expect(rowOf(page, 'Meta')).toContainText('Matches saved stock')
    await expect(rowOf(page, 'Sovereign AI')).toContainText('New outside company')
    await expect(rowOf(page, 'ASML')).toContainText('Matches outside company')
    await expect(rowOf(page, 'ASML').getByRole('checkbox', { name: /TSMC/ })).toBeChecked()
    await d.getByRole('checkbox', { name: 'Include Intel' }).click()
    const save = d.getByRole('button', { name: /^Save \d+ relations/ })
    await expect(save).toContainText('Save 15 relations')
    await expect(save).toContainText('+ 4 watch points')
    await save.click()
    // 15 on the button: 14 new relations and ASML→TSMC, which exists and is skipped.
    await expect(toastOf(page, '14 relations added · 12 outside companies created · 4 watch points added · 1 skipped')).toBeVisible()
    await expect(d).toHaveCount(0)
    await expect(relationsHeading(page)).toBeFocused()
    const after = await seed.rel.read(nvda)
    expect(after.relations.length - before.nvda).toBe(14)
    expect((await seed.rel.companies()).length - before.companies).toBe(12)
    expect(after.watchPoints).toHaveLength(reads.watchPoints.length + 4)
    await expect(section(page).getByRole('heading', { level: 3, name: /^Customers/ })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Actions for Sovereign AI as a customer' })).toBeVisible()
  })

  test('TC-E-1509: an ambiguous ticker asks which stock and the choice is saved', async ({ page }) => {
    const seed = await seedBare()
    const us = await seed.api.stock({ ticker: 'PTT', market: 'US', exchange: 'NYSE', name: 'PTT US' })
    const thai = await seed.api.stock(th('PTT', { name: 'PTT Thai' }))
    await openStock(page, seed)
    const d = await previewOf(page, JSON.stringify({ suppliers: [{ name: 'PTT', ticker: 'PTT' }] }))
    const row = rowOf(page, 'PTT')
    await expect(row).toContainText('Needs a choice')
    await expect(row.getByRole('checkbox')).not.toBeChecked()
    await row.getByRole('combobox', { name: 'Match for PTT' }).click()
    await page.getByRole('option', { name: /TH · PTT/ }).click()
    await expect(row.getByRole('checkbox')).toBeChecked()
    await d.getByRole('button', { name: /^Save 1 relation/ }).click()
    await expect(toastOf(page, '1 relations added · 0 outside companies created · 0 watch points added · 0 skipped')).toBeVisible()
    const read = await seed.rel.read(seed.stocks['NVDA']!.id)
    expect(read.relations.map((r) => r.fromId)).toEqual([thai.id])
    expect(read.relations[0]?.fromId).not.toBe(us.id)
  })

  test('TC-E-1510: another tab records a relation between preview and save: it is skipped, not duplicated', async ({ browser }) => {
    const seed = await seedSrA()
    const context = await browser.newContext()
    const a = await context.newPage()
    const b = await context.newPage()
    await openStock(a, seed)
    await openStock(b, seed)
    const text = JSON.stringify({ customers: [{ name: 'Meta', ticker: 'META' }, { name: 'Amazon', ticker: 'AMZN' }] })
    const d = await previewOf(a, text)
    await seed.rel.add('supplies', { stockId: seed.stocks['NVDA']!.id }, { stockId: seed.stocks['META']!.id })
    await d.getByRole('button', { name: /^Save 2 relations/ }).click()
    await expect(toastOf(a, '1 relations added · 0 outside companies created · 0 watch points added · 1 skipped')).toBeVisible()
    const read = await seed.rel.read(seed.stocks['NVDA']!.id)
    expect(read.relations.filter((r) => r.toId === seed.stocks['META']!.id)).toHaveLength(1)
    await context.close()
  })

  test('TC-E-1511: a save the server refuses leaves nothing behind and the preview stays', async ({ page }) => {
    const seed = await seedBare()
    const nvda = seed.stocks['NVDA']!.id
    for (let i = 0; i < 19; i++) await seed.rel.addPoint(nvda, `W${i}`)
    await openStock(page, seed)
    const text = JSON.stringify({ suppliers: [{ name: 'TSMC', ticker: 'TSM' }], edges_to_watch: ['a', 'b', 'c'] })
    const d = await previewOf(page, text)
    const before = await counts(seed)
    await d.getByRole('button', { name: /^Save 1 relation/ }).click()
    await expect(d).toContainText('Nothing was saved: This stock already has 20 watch points.')
    await expect(d.getByRole('button', { name: 'Try again' })).toBeVisible()
    await expect(d.getByRole('checkbox', { name: 'Include TSMC' })).toBeChecked()
    expect(await counts(seed)).toEqual(before)
    expect((await seed.rel.read(nvda)).watchPoints).toHaveLength(19)
    await d.getByLabel('Add all 3 watch points').click()
    await d.getByRole('button', { name: /^Try again/ }).click()
    await expect(toastOf(page, '1 relations added · 1 outside companies created · 0 watch points added · 0 skipped')).toBeVisible()
    expect(dialogOf(page)).toBeTruthy()
  })
})
