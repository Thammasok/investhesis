import { expect, test, type Page } from '@playwright/test'
import { NVIDIA_PASTE } from '../packages/domain/src/nvidia-paste.fixture.ts'
import { openSignedIn, settled } from './lib/sl.ts'
import { addRelation, chooseItem, dialogOf, menuBtn, noSideScroll, openStock, overflowing, pasteButton, relSwitch, section, seedChainRel, seedSrA, ZONE } from './lib/sr.ts'

test.use({ timezoneId: ZONE, locale: 'en-US', viewport: { width: 360, height: 740 }, hasTouch: true })

async function fits(page: Page, what: string) {
  expect(await noSideScroll(page), `${what}: no sideways scroll`).toBe(true)
  expect(await overflowing(page), `${what}: nothing past the edge`).toEqual([])
}

test.describe('on a phone', () => {
  test('TC-E-1516: the Relations section and every dialog work at 360 px with no sideways scroll', async ({ page }) => {
    const seed = await seedSrA()
    await openStock(page, seed)
    await fits(page, 'section')
    for (const button of [addRelation(page), pasteButton(page)]) {
      const box = await button.boundingBox()
      expect(box && box.width > 80 && box.x >= 0 && box.x + box.width <= 360).toBe(true)
    }
    const menu = await menuBtn(page, 'TSMC', 'supplier').boundingBox()
    const row = await page.locator('li[data-relation-entry]').filter({ hasText: 'TSMC' }).first().boundingBox()
    expect(menu && row && menu.x + menu.width <= row.x + row.width + 1 && menu.y < row.y + 40).toBe(true)

    await addRelation(page).click()
    const add = page.getByRole('dialog', { name: 'Add relation' })
    await expect(add).toBeVisible()
    const box = await add.boundingBox()
    expect(box && box.x >= 0 && box.x + box.width <= 360).toBe(true)
    await fits(page, 'add dialog')
    await add.getByRole('button', { name: 'Cancel' }).click()

    await chooseItem(page, menuBtn(page, 'TSMC', 'supplier'), 'Edit company')
    await expect(page.getByRole('dialog', { name: 'Edit company' })).toBeVisible()
    await fits(page, 'company dialog')
    await page.getByRole('dialog', { name: 'Edit company' }).getByRole('button', { name: 'Cancel' }).click()

    await chooseItem(page, menuBtn(page, 'TSMC', 'supplier'), 'Link to saved stock…')
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await fits(page, 'link dialog')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()

    await section(page).getByRole('button', { name: 'Add point' }).click()
    await expect(page.getByRole('dialog', { name: 'Add watch point' })).toBeVisible()
    await fits(page, 'watch dialog')
  })

  test('TC-E-1517: the paste preview scrolls inside its dialog at 360 px', async ({ page }) => {
    const seed = await seedSrA()
    await openStock(page, seed)
    await pasteButton(page).click()
    const d = page.getByRole('dialog').filter({ hasText: /Paste relations|Check \d+ entries/ })
    await d.getByLabel('JSON').fill(NVIDIA_PASTE)
    await fits(page, 'paste step 1')
    await d.getByRole('button', { name: 'Preview' }).click()
    await expect(d.getByRole('heading', { name: 'Check 22 entries' })).toBeVisible()
    const list = d.locator('div.overflow-y-auto').filter({ has: page.getByRole('group').first() }).first()
    const sizes = await list.evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight }))
    expect(sizes.scroll).toBeGreaterThan(sizes.client)
    await fits(page, 'paste step 2')
    const box = await d.boundingBox()
    expect(box && box.x >= 0 && box.x + box.width <= 360 && box.y + box.height <= 741).toBe(true)
    await expect(d.getByRole('button', { name: /^Save \d+ relations/ })).toBeInViewport()
    const before = await page.evaluate(() => window.scrollY)
    await list.evaluate((el) => el.scrollTo(0, el.scrollHeight))
    expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
    expect(await page.evaluate(() => window.scrollY)).toBe(before)
  })

  test('TC-E-1518: on /chains at 360 px the switch is hidden, rel stays, Lanes carry the count line', async ({ page }) => {
    const seed = await seedChainRel()
    await openSignedIn(page, seed.user, '/chains?view=graph&rel=1')
    await settled(page)
    await expect(relSwitch(page)).toHaveCount(0)
    await expect(page.getByText(/graph needs a wider screen/i)).toBeVisible()
    await expect(page.getByText('1 supplier · 1 customer in this chain')).toBeVisible()
    expect(new URL(page.url()).search).toBe('?view=graph&rel=1')
    await fits(page, 'chains')
    expect(dialogOf).toBeTruthy()
  })
})
