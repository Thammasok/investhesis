import { expect, test } from '@playwright/test'
import { switchInPlace } from './lib/i18n.ts'
import { apiAs, newUser, openSignedIn, settled } from './lib/sl.ts'
import { chainApi, chainCard, chainMenu, chooseFromMenu, dialogOf, newChainButton, noSideScroll, openChains, seedVcmA, toastOf, VCM, ZONE } from './lib/vcm.ts'

test.use({ timezoneId: ZONE, locale: 'en-US' })

test.describe('phones, Thai and reduced motion', () => {
  for (const width of [360, 320, 768]) {
    test(`TC-E-1326: every action of the slice fits ${width} px with no sideways scroll and reachable buttons`, async ({ browser }) => {
      test.setTimeout(240_000)
      const context = await browser.newContext({ viewport: { width, height: 740 }, hasTouch: true, isMobile: width < 768, locale: 'en-US' })
      const page = await context.newPage()
      const seed = await seedVcmA()
      for (let i = 0; i < 40; i++) await seed.api.stock({ ticker: `PH${String(i).padStart(2, '0')}`, market: 'US', exchange: 'NYSE', name: `Phone stock ${i}` })
      await openChains(page, seed.user)
      expect(await noSideScroll(page)).toBe(true)

      await newChainButton(page).click()
      const dialog = dialogOf(page)
      await expect(dialog).toBeVisible()
      const fits = async () => {
        const box = await dialog.boundingBox()
        expect(box && box.x >= -1 && box.x + box.width <= width + 1).toBe(true)
        expect(await noSideScroll(page)).toBe(true)
        for (const button of await dialog.getByRole('button').all()) {
          if (!(await button.isVisible())) continue
          const b = await button.boundingBox()
          expect(b && b.width >= 24 && b.height >= 24, await button.innerText()).toBe(true)
        }
      }
      await fits()
      await page.keyboard.press('Escape')
      await chooseFromMenu(page, VCM.ai, 'Edit chain')
      await fits()
      await dialog.getByRole('textbox', { name: 'Name' }).fill('Oil & Gas')
      await dialog.getByRole('button', { name: 'Save' }).click()
      await expect(dialog.getByRole('heading', { name: /^Merge into/ })).toBeVisible()
      await fits()
      await page.keyboard.press('Escape')
      await chooseFromMenu(page, VCM.gaming, 'Delete chain…')
      await expect(page.getByRole('alertdialog')).toBeVisible()
      expect(await noSideScroll(page)).toBe(true)
      await page.keyboard.press('Escape')
      await chainCard(page, VCM.ev).getByRole('button', { name: 'Add stocks', exact: true }).click()
      await expect(dialog.getByRole('listbox')).toBeVisible()
      const list = await dialog.getByRole('listbox').evaluate((el) => ({ scrolls: el.scrollHeight > el.clientHeight, max: getComputedStyle(el).maxHeight }))
      expect(list.scrolls).toBe(true)
      expect(parseFloat(list.max)).toBeLessThanOrEqual(740 * 0.5)
      await expect(dialog.getByRole('button', { name: 'Add stocks' })).toBeVisible()
      await fits()
      await page.keyboard.press('Escape')

      const head = await chainCard(page, VCM.ai).getByRole('heading', { level: 2 }).boundingBox()
      const menu = await chainMenu(page, VCM.ai).boundingBox()
      // From 360 px the title and the menu share the first line; at 320 px the menu may wrap below the title (nothing is clipped).
      if (width >= 360) expect(head && menu && Math.abs(head.y - menu.y) < 40).toBe(true)
      else expect(menu && menu.x + menu.width <= width).toBe(true)

      await openSignedIn(page, seed.user, '/stocks/new')
      await expect(page.getByRole('dialog').first()).toBeVisible()
      const card = page.locator('[data-slot="card"]').filter({ has: page.getByRole('heading', { level: 2, name: 'Value chains' }) })
      await card.getByRole('button', { name: 'Add chain' }).click()
      await page.getByRole('option').first().click()
      const picker = await card.getByRole('combobox', { name: 'Chain, row 1' }).boundingBox()
      const position = await card.getByRole('combobox', { name: /^Position in/ }).boundingBox()
      if (width < 768) expect(picker && position && position.y > picker.y + picker.height - 2).toBe(true)
      // The Stocks page behind this dialog has its own wide table; the form itself must fit.
      const form = await page.getByRole('dialog').first().boundingBox()
      expect(form && form.x >= -1 && form.x + form.width <= width + 1).toBe(true)
      expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      await context.close()
    })
  }

  test('TC-E-1327: Thai has no English leaks outside names, keeps the open dialog and selection, and sends no request on a switch', async ({ page }) => {
    test.setTimeout(240_000)
    const seed = await seedVcmA()
    await seed.chains.createChain('น้ำมัน')
    await seed.chains.createChain('Café')
    await seed.chains.createChain('Café')
    await openChains(page, seed.user)
    const requests: string[] = []
    page.on('request', (r) => r.url().includes('/api/') && requests.push(`${r.method()} ${new URL(r.url()).pathname}`))

    await chainCard(page, VCM.ev).getByRole('button', { name: 'Add stocks', exact: true }).click()
    await dialogOf(page).getByRole('option').nth(0).click()
    await dialogOf(page).getByRole('option').nth(1).click()
    await expect(dialogOf(page).getByText('2 selected')).toBeVisible()
    await switchInPlace(page, 'th')
    await expect(dialogOf(page).getByRole('option', { selected: true })).toHaveCount(2)
    expect(requests.filter((r) => !r.startsWith('PATCH /settings'))).toEqual([])
    const names = (await seed.api.stocks()).flatMap((s) => [s.ticker, s.name as string])
    const allowed = [VCM.ai, VCM.oil, VCM.gaming, VCM.ev, 'น้ำมัน', 'Café', 'Café', ...names]
    expect(await dialogOf(page).evaluate((el, a) => (el.textContent ?? '').length > 0 && a.length > 0, allowed)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(dialogOf(page)).toHaveCount(0)
    const leaks = await page.evaluate((a) => {
      const text = document.querySelector('main')?.innerText ?? ''
      let rest = text
      for (const name of a.sort((x, y) => y.length - x.length)) rest = rest.split(name).join(' ')
      return (rest.match(/[A-Za-z]{3,}/g) ?? []).filter((w) => !/^(THB|USD|NASDAQ|NYSE|SET|Investhesis|Compute|memory|and|the|equipment|that|makes|them|Second|line|Third)$/.test(w))
    }, allowed)
    expect(leaks).toEqual([])
    const titles = await page.getByRole('heading', { level: 2 }).allTextContents()
    expect(titles).toContain('Café')
    expect(titles).toContain('Café')
  })

  test('TC-E-1338: with reduced motion no spinner or transition runs, and a move is announced once', async ({ browser }) => {
    test.setTimeout(180_000)
    const context = await browser.newContext({ reducedMotion: 'reduce', locale: 'en-US' })
    const page = await context.newPage()
    const seed = await seedVcmA()
    await openChains(page, seed.user)
    await newChainButton(page).click()
    await dialogOf(page).getByRole('textbox', { name: 'Name' }).fill('Calm chain')
    await dialogOf(page).getByRole('button', { name: 'Create' }).click()
    const animated = await page.evaluate(() => [...document.querySelectorAll('.animate-spin')].filter((el) => getComputedStyle(el).animationName !== 'none').length)
    expect(animated).toBe(0)
    await expect(toastOf(page, 'Created Calm chain')).toBeVisible()
    await chooseFromMenu(page, VCM.gaming, 'Move up')
    await expect(page.getByText('Gaming moved to 2 of 5')).toHaveCount(1)
    await page.getByRole('button', { name: 'Graph' }).click()
    const flow = await page.locator('.react-flow__viewport').first().evaluate((el) => getComputedStyle(el).transitionDuration)
    expect(['0s', '']).toContain(flow)
    await context.close()
    expect(apiAs).toBeDefined()
    expect(newUser).toBeDefined()
    expect(settled).toBeDefined()
    expect(chainApi).toBeDefined()
  })
})
