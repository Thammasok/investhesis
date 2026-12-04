import { expect, test } from '@playwright/test'
import { apiAs, settled } from './lib/sl.ts'
import {
  areaHeading,
  chainApi,
  chainCard,
  chainMenu,
  chooseFromMenu,
  dialogOf,
  entryOf,
  expectChainOrder,
  fillChainDialog,
  headingOf,
  menuOf,
  newChainButton,
  openChains,
  seedVcmA,
  toastOf,
  VCM,
  ZONE,
} from './lib/vcm.ts'

test.use({ timezoneId: ZONE, locale: 'en-US' })

const names = [VCM.ai, VCM.oil, VCM.gaming, VCM.ev]

test.describe('manage chains: create, edit, merge, order, delete', () => {
  test('TC-E-1300: New chain creates a last, empty card with its description and focuses its heading', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedVcmA()
    await openChains(page, seed.user)

    await newChainButton(page).click()
    await fillChainDialog(page, { name: 'EV Charging', description: 'Chargers and\nconnectors' })
    await dialogOf(page).getByRole('button', { name: 'Create' }).click()

    await expect(toastOf(page, 'Created EV Charging')).toBeVisible()
    await expectChainOrder(page, [...names, 'EV Charging'])
    const created = (await seed.chains.chains()).find((c) => c.name === 'EV Charging')
    expect(created?.order).toBe(4)
    await expect(headingOf(page, created?.id ?? '')).toBeFocused()
    await expect(chainCard(page, 'EV Charging')).toContainText('No stocks yet')
    await page.reload()
    await settled(page)
    await expectChainOrder(page, [...names, 'EV Charging'])
    await expect(chainCard(page, 'EV Charging')).toContainText('Chargers and')
    expect((await seed.chains.chains()).map((c) => [c.name, c.order])).toEqual([...names, 'EV Charging'].map((n, i) => [n, i]))
    await page.getByRole('button', { name: 'Graph' }).click()
    await expect(page.getByRole('navigation', { name: 'Chains' })).toContainText('EV Charging')
  })

  test('TC-E-1301: a taken name offers Open it, the 200-chain limit disables New chain, a long name is cut at 60', async ({ page }) => {
    test.setTimeout(180_000)
    const seed = await seedVcmA()
    await openChains(page, seed.user)

    await newChainButton(page).click()
    await fillChainDialog(page, { name: 'ai & semis' })
    await dialogOf(page).getByRole('button', { name: 'Create' }).click()
    await expect(dialogOf(page)).toContainText('A chain named "AI & Semis" already exists.')
    await expect(dialogOf(page).getByRole('textbox', { name: 'Name' })).toHaveValue('ai & semis')
    await dialogOf(page).getByRole('button', { name: 'Open it' }).click()
    await expect(dialogOf(page)).toHaveCount(0)
    await expect(headingOf(page, seed.id[VCM.ai] ?? '')).toBeFocused()

    await newChainButton(page).click()
    await dialogOf(page).getByRole('textbox', { name: 'Name' }).fill('x'.repeat(75))
    await expect(dialogOf(page).getByRole('textbox', { name: 'Name' })).toHaveValue('x'.repeat(60))
    await page.keyboard.press('Escape')

    const full = await seedVcmA()
    for (let i = 4; i < 199; i++) await full.chains.createChain(`Filler ${i}`)
    await openChains(page, full.user)
    await newChainButton(page).click()
    await fillChainDialog(page, { name: 'The 200th' })
    await dialogOf(page).getByRole('button', { name: 'Create' }).click()
    await expect(toastOf(page, 'Created The 200th')).toBeVisible()
    await expect(newChainButton(page)).toHaveAttribute('aria-disabled', 'true')
    expect(await full.chains.chains()).toHaveLength(200)
  })

  test('TC-E-1302: an edit shows the same chain in Lanes, Graph header and list; a no-change save sends nothing', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedVcmA()
    await openChains(page, seed.user)
    const patches: string[] = []
    page.on('request', (r) => r.method() === 'PATCH' && patches.push(new URL(r.url()).pathname))

    await chooseFromMenu(page, VCM.ai, 'Edit chain')
    await fillChainDialog(page, { name: 'AI and Semis', description: 'a\nb\nc\nd' })
    await dialogOf(page).getByRole('button', { name: 'Save' }).click()
    await expect(toastOf(page, 'Saved AI and Semis')).toBeVisible()
    await expectChainOrder(page, ['AI and Semis', VCM.oil, VCM.gaming, VCM.ev])

    await page.getByRole('button', { name: 'Graph' }).click()
    await page.getByRole('navigation', { name: 'Chains' }).getByRole('link', { name: /^Gaming/ }).click()
    await chooseFromMenu(page, VCM.gaming, 'Edit chain')
    await fillChainDialog(page, { name: 'Games' })
    await dialogOf(page).getByRole('button', { name: 'Save' }).click()
    await expect(toastOf(page, 'Saved Games')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Graph of Games' })).toBeVisible()
    expect(new URL(page.url()).searchParams.get('chain')).toBe(seed.id[VCM.gaming])
    await expect(page.getByText(/The chosen chain is not in this view/)).toHaveCount(0)

    await page.reload()
    await settled(page)
    await expect(page.getByRole('region', { name: 'Graph of Games' })).toBeVisible()
    const before = patches.length
    await chooseFromMenu(page, 'Games', 'Edit chain')
    await dialogOf(page).getByRole('button', { name: 'Save' }).click()
    await expect(toastOf(page, 'No changes to save')).toBeVisible()
    expect(patches.length).toBe(before)
  })

  test('TC-E-1303: a merge names both chains, keeps the target position, copies the description and leaves no gap', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedVcmA()
    const { chains, api, stocks } = seed
    const a = await chains.createChain('AI semis', 'from A')
    const x = await chains.createChain('X chain')
    const b = await chains.createChain('Target')
    const ids = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7'].map(async (t) => (await api.stock({ ticker: t, market: 'US', exchange: 'NYSE', name: t })).id)
    const [s1, s2, s3, ...rest] = await Promise.all(ids)
    await chains.addStocks(a.id, [s1 as string, s2 as string, s3 as string], 'Upstream')
    await chains.addStocks(b.id, [s3 as string, ...(rest as string[]).slice(0, 4)], 'Midstream')
    await openChains(page, seed.user)

    await chooseFromMenu(page, 'AI semis', 'Edit chain')
    await fillChainDialog(page, { name: 'target' })
    await dialogOf(page).getByRole('button', { name: 'Save' }).click()
    const dialog = dialogOf(page)
    await expect(dialog.getByRole('heading', { name: /^Merge into/ })).toBeFocused()
    await expect(dialog).toContainText('"AI semis" (3 stocks) and "Target" (5 stocks)')
    await expect(dialog).toContainText('1 stock is in both')
    await dialog.getByRole('button', { name: 'Back' }).click()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await dialog.getByRole('button', { name: 'Merge 7 stocks' }).click()

    await expect(toastOf(page, /^Merged into target · 7 stocks/)).toBeVisible()
    await expect(toastOf(page, 'Undo')).toHaveCount(0)
    await expect(headingOf(page, b.id)).toBeFocused()
    await expectChainOrder(page, [...names, 'X chain', 'target'])
    const after = await chains.chains()
    expect(after.map((c) => c.order)).toEqual(after.map((_, i) => i))
    expect(after.find((c) => c.id === b.id)).toMatchObject({ name: 'target', description: 'from A', stockCount: 7 })
    const members = await api.call<{ chain: unknown }>('GET', '/stocks')
    expect(JSON.stringify(members.body)).toContain('Midstream')
    expect(x.id).toBeDefined()
    expect(stocks['NVDA']).toBeDefined()
  })

  test('TC-E-1304: the order is saved, shown the same everywhere, and announced', async ({ page, browser }) => {
    test.setTimeout(120_000)
    const seed = await seedVcmA()
    await openChains(page, seed.user)

    await chooseFromMenu(page, VCM.ai, 'Move down')
    await expect(page.getByText('AI & Semis moved to 2 of 4')).toBeAttached()
    await expect(menuOf(page, seed.id[VCM.ai] ?? '')).toBeFocused()
    await chooseFromMenu(page, VCM.ev, 'Move up')
    await chooseFromMenu(page, VCM.ev, 'Move up')
    await expectChainOrder(page, [VCM.oil, VCM.ev, VCM.ai, VCM.gaming])

    await chainMenu(page, VCM.oil).click()
    await expect(page.getByRole('menuitem', { name: 'Move up' })).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    await chainMenu(page, VCM.gaming).click()
    await expect(page.getByRole('menuitem', { name: 'Move down' })).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    expect((await seed.chains.chains()).map((c) => c.name)).toEqual([VCM.oil, VCM.ev, VCM.ai, VCM.gaming])

    await page.reload()
    await expectChainOrder(page, [VCM.oil, VCM.ev, VCM.ai, VCM.gaming])
    await page.getByRole('button', { name: 'Graph' }).click()
    await expect(page.getByRole('navigation', { name: 'Chains' }).getByRole('link').first()).toContainText(VCM.oil)
    const second = await browser.newContext({ locale: 'en-US' })
    const other = await second.newPage()
    await openChains(other, seed.user)
    await expectChainOrder(other, [VCM.oil, VCM.ev, VCM.ai, VCM.gaming])
    await second.close()
  })

  test('TC-E-1305: Delete counts the stocks, focuses Cancel, and Undo restores the chain, its place and every position', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedVcmA()
    await openChains(page, seed.user)
    const before = (await seed.api.stocks()).map((s) => [s.ticker, JSON.stringify(s.chains)])

    await chooseFromMenu(page, VCM.ai, 'Delete chain…')
    const dialog = page.getByRole('alertdialog')
    await expect(dialog).toContainText('6 stocks will leave this chain. They stay saved; only this chain is removed from them.')
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await dialog.getByRole('button', { name: 'Delete chain' }).click()

    const undo = toastOf(page, /^Deleted AI & Semis/).getByRole('button', { name: 'Undo' })
    await expect(undo).toBeVisible()
    expect((await seed.chains.chains()).map((c) => c.name)).toEqual([VCM.oil, VCM.gaming, VCM.ev])
    expect(await seed.api.stocks()).toHaveLength(12)
    await undo.click()
    await expectChainOrder(page, names)
    await expect(headingOf(page, seed.id[VCM.ai] ?? '')).toBeFocused()
    expect((await seed.api.stocks()).map((s) => [s.ticker, JSON.stringify(s.chains)])).toEqual(before)
    expect((await seed.chains.chains())[0]).toMatchObject({ name: VCM.ai, description: expect.stringContaining('Compute'), order: 0 })

    await chooseFromMenu(page, VCM.oil, 'Delete chain…')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete chain' }).click()
    await expect(toastOf(page, /^Deleted Oil & Gas/)).toBeVisible()
    await expect(toastOf(page, /^Deleted Oil & Gas/)).toHaveCount(0, { timeout: 12_000 })
    expect((await seed.chains.chains()).map((c) => c.name)).not.toContain(VCM.oil)
  })

  test('TC-E-1306: Undo says so when the name was taken or a stock vanished, and leaves no orphan', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedVcmA()
    await openChains(page, seed.user)

    await chooseFromMenu(page, VCM.ai, 'Delete chain…')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete chain' }).click()
    await expect(toastOf(page, /^Deleted AI & Semis/)).toBeVisible()
    await seed.chains.createChain('AI & Semis')
    await toastOf(page, /^Deleted AI & Semis/).getByRole('button', { name: 'Undo' }).click()
    await expect(toastOf(page, "Couldn't restore AI & Semis: another chain now has that name.")).toBeVisible()
    expect((await seed.chains.chains()).filter((c) => c.name === 'AI & Semis')).toHaveLength(1)
    expect((await seed.chains.chains()).find((c) => c.name === 'AI & Semis')?.stockCount).toBe(0)

    await chooseFromMenu(page, VCM.oil, 'Delete chain…')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete chain' }).click()
    await expect(toastOf(page, /^Deleted Oil & Gas/)).toBeVisible()
    await seed.api.call('DELETE', `/stocks/${seed.stocks['BCP']?.id}`)
    await toastOf(page, /^Deleted Oil & Gas/).getByRole('button', { name: 'Undo' }).click()
    await expect(toastOf(page, /^Restored Oil & Gas · 1 stock no longer exists/)).toBeVisible()
    expect((await seed.chains.chains()).find((c) => c.name === VCM.oil)?.stockCount).toBe(2)
  })
})

test.describe('manage stocks in a chain', () => {
  test('TC-E-1307: Add stocks from an area and from the card land where chosen, Held marked, and Graph redraws', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedVcmA()
    await openChains(page, seed.user, '?market=US')

    await chainCard(page, VCM.gaming).getByRole('button', { name: 'Add stocks', exact: true }).click()
    const dialog = dialogOf(page)
    await expect(dialog.getByRole('option', { name: /^PTT/ }).first()).toBeVisible()
    await dialog.getByRole('searchbox').fill('aapl')
    await dialog.getByRole('option', { name: /^AAPL/ }).click()
    await dialog.getByRole('searchbox').fill('ko')
    await dialog.getByRole('option', { name: /^KO/ }).click()
    await dialog.getByRole('button', { name: 'Add 2 stocks' }).click()

    await expect(toastOf(page, 'Added 2 stocks to Gaming')).toBeVisible()
    await expect(areaHeading(page, seed.id[VCM.gaming] ?? '', 'NoPosition')).toBeFocused()
    expect((await seed.chains.chains()).find((c) => c.name === VCM.gaming)?.stockCount).toBe(4)
    await page.getByRole('button', { name: 'Graph' }).click()
    await page.getByRole('navigation', { name: 'Chains' }).getByRole('link', { name: /^Gaming/ }).click()
    await expect(page.getByRole('region', { name: 'Graph of Gaming' }).getByRole('link', { name: /^AAPL/ })).toBeVisible()
    await page.goto(`/stocks/${seed.stocks['AAPL']?.id}`)
    await expect(page.getByRole('link', { name: /Gaming/ })).toBeVisible()
  })

  test('TC-E-1309: Move to, Remove and Undo keep the right focus and the right chains', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedVcmA()
    await openChains(page, seed.user)
    const ai = seed.id[VCM.ai] ?? ''
    const gaming = seed.id[VCM.gaming] ?? ''

    await chainCard(page, VCM.ai).getByRole('button', { name: 'Actions for TSM' }).click()
    await page.getByRole('menuitem', { name: 'Downstream' }).click()
    await expect(entryOf(page, ai, seed.stocks['TSM']?.id ?? '')).toBeFocused()

    await chainCard(page, VCM.gaming).getByRole('button', { name: 'Actions for NVDA' }).click()
    await page.getByRole('menuitem', { name: 'Remove from chain' }).click()
    await expect(toastOf(page, 'Removed NVDA from Gaming')).toBeVisible()
    await expect(areaHeading(page, gaming, 'Midstream')).toBeFocused()
    await toastOf(page, 'Removed NVDA from Gaming').getByRole('button', { name: 'Undo' }).click()
    await expect(entryOf(page, gaming, seed.stocks['NVDA']?.id ?? '')).toBeFocused()

    await chainCard(page, VCM.ai).getByRole('button', { name: 'Actions for ASML' }).click()
    await page.getByRole('menuitem', { name: 'Remove from chain' }).click()
    await expect(toastOf(page, 'Removed ASML from AI & Semis')).toBeVisible()
    await expect(toastOf(page, 'Removed ASML from AI & Semis')).toHaveCount(0, { timeout: 12_000 })
    const stocks = await seed.api.stocks()
    expect(stocks.find((s) => s.ticker === 'ASML')?.chains).toEqual([])
    expect(JSON.stringify(stocks.find((s) => s.ticker === 'NVDA')?.chains)).toContain('Gaming')
    expect(JSON.stringify(stocks.find((s) => s.ticker === 'NVDA')?.chains)).toContain('AI & Semis')
    expect(JSON.stringify(stocks.find((s) => s.ticker === 'TSM')?.chains)).toContain('Downstream')
  })

  test('TC-E-1310: a stale tab learns the chain is gone and nothing is written for it', async ({ page, browser }) => {
    test.setTimeout(120_000)
    const seed = await seedVcmA()
    await openChains(page, seed.user)
    const second = await browser.newContext({ locale: 'en-US' })
    const other = await second.newPage()
    await openChains(other, seed.user)
    await other.getByRole('region', { name: VCM.ev }).getByRole('button', { name: `Actions for ${VCM.ev}` }).click()
    await other.getByRole('menuitem', { name: 'Delete chain…' }).click()
    await other.getByRole('alertdialog').getByRole('button', { name: 'Delete chain' }).click()
    await expect(other.locator('[data-sonner-toast]').filter({ hasText: /^Deleted EV Batteries/ })).toBeVisible()
    await second.close()

    await chainCard(page, VCM.ev).getByRole('button', { name: 'Add stocks', exact: true }).click()
    await dialogOf(page).getByRole('option').first().click()
    await dialogOf(page).getByRole('button', { name: /^Add 1 stock$/ }).click()

    await expect(dialogOf(page).getByRole('alert')).toBeVisible()
    await expect(toastOf(page, /^Added/)).toHaveCount(0)
    expect((await seed.chains.chains()).map((c) => c.name)).not.toContain(VCM.ev)
    const orphans = await seed.api.stocks()
    expect(orphans.every((s) => !(s.chains as { name: string }[]).some((c) => c.name === VCM.ev))).toBe(true)
  })

  test('TC-E-1311: a stale merge is a 404 or shows the real counts, never a silent merge, duplicate or gap', async ({ page, browser }) => {
    test.setTimeout(120_000)
    const seed = await seedVcmA()
    const a = await seed.chains.createChain('Left')
    const b = await seed.chains.createChain('Right')
    const s1 = await seed.api.stock({ ticker: 'L1', market: 'US', exchange: 'NYSE', name: 'L1' })
    await seed.chains.addStocks(a.id, [s1.id], 'Upstream')
    await openChains(page, seed.user)
    const second = await browser.newContext({ locale: 'en-US' })
    const other = await second.newPage()
    await openChains(other, seed.user)
    await seed.chains.patchChain(a.id, { name: 'Right', merge: true })
    await second.close()

    await chooseFromMenu(page, 'Left', 'Edit chain')
    await fillChainDialog(page, { name: 'Right' })
    await dialogOf(page).getByRole('button', { name: 'Save' }).click()
    await dialogOf(page).getByRole('button', { name: /^Merge \d+ stocks?$/ }).click()

    await expect(dialogOf(page)).toContainText('This chain no longer exists.')
    const after = await seed.chains.chains()
    expect(after.map((c) => c.order)).toEqual(after.map((_, i) => i))
    expect(after.filter((c) => c.name === 'Right')).toHaveLength(1)
    expect(b.id).toBeDefined()
    expect(await apiAs(seed.user).then((x) => chainApi(x).chains())).toHaveLength(after.length)
  })
})
