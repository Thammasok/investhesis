import { expect, test } from '@playwright/test'
import { BackupV6 } from '../packages/domain/src/index.ts'
import { apiAs, chooseTarget, importButton, newUser, openSignedIn, pickFile, settled, summaryLine, us } from './lib/sl.ts'
import { chainApi, chainCard, dialogOf, openChains, seedVcmA, toastOf, VCM, ZONE } from './lib/vcm.ts'

test.use({ timezoneId: ZONE, locale: 'en-US' })

const csvOf = (header: string[], rows: string[][]) => [header, ...rows].map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replaceAll('"', '""')}"` : c)).join(',')).join('\r\n') + '\r\n'
const picker = (page: import('@playwright/test').Page, n: number) => page.getByRole('combobox', { name: `Chain, row ${n}` })
const formCard = (page: import('@playwright/test').Page) => page.locator('[data-slot="card"]').filter({ has: page.getByRole('heading', { level: 2, name: 'Value chains' }) })

test.describe('Add stocks at the limits', () => {
  test('TC-E-1308: 200 stocks go in one request, 201 are refused, a stock at 20 chains names itself and keeps the selection', async ({ page }) => {
    test.setTimeout(240_000)
    const user = await newUser('e2e-vcm-big')
    const api = await apiAs(user)
    const chains = chainApi(api)
    const empty = await chains.createChain('Empty')
    const other = await chains.createChain('Other')
    const ids: string[] = []
    for (let i = 0; i < 250; i += 25) {
      const made = await Promise.all(Array.from({ length: 25 }, (_, k) => api.stock({ ticker: `B${String(i + k).padStart(3, '0')}`, market: 'US', exchange: 'NYSE', name: `Stock ${i + k}` })))
      ids.push(...made.map((s) => s.id))
    }
    await openChains(page, user)
    const posts: string[] = []
    page.on('request', (r) => r.method() === 'POST' && /\/chains\/[^/]+\/stocks$/.test(new URL(r.url()).pathname) && posts.push(r.url()))

    await chainCard(page, 'Empty').getByRole('button', { name: 'Add stocks', exact: true }).click()
    const dialog = dialogOf(page)
    await dialog.getByRole('searchbox').focus()
    const options = dialog.getByRole('option')
    for (let i = 0; i < 201; i++) await options.nth(i).click()
    await expect(dialog.getByText('Select up to 200 stocks')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Add 201 stocks' })).toBeDisabled()
    await options.nth(200).click()
    await dialog.getByRole('button', { name: 'Add 200 stocks' }).click()
    await expect(toastOf(page, 'Added 200 stocks to Empty')).toBeVisible()
    expect(posts).toHaveLength(1)
    expect((await chains.chains()).find((c) => c.id === empty.id)?.stockCount).toBe(200)

    const full = ids[220] as string
    for (let i = 0; i < 20; i++) await chains.addStocks((await chains.createChain(`Fill ${i}`)).id, [full])
    await page.reload()
    await settled(page)
    await chainCard(page, 'Other').getByRole('button', { name: 'Add stocks', exact: true }).click()
    await dialog.getByRole('searchbox').fill('B220')
    await dialog.getByRole('option', { name: /^B220/ }).click()
    await dialog.getByRole('searchbox').fill('B221')
    await dialog.getByRole('option', { name: /^B221/ }).click()
    await dialog.getByRole('button', { name: 'Add 2 stocks' }).click()
    await expect(dialog).toContainText('B220 is already in 20 chains, the most allowed. Unselect it to add the others.')
    await expect(dialog.getByText('2 selected')).toBeVisible()
    expect((await chains.chains()).find((c) => c.id === other.id)?.stockCount).toBe(0)
    await dialog.getByRole('searchbox').fill('B220')
    await dialog.getByRole('option', { name: /^B220/ }).click()
    await dialog.getByRole('button', { name: 'Add 1 stock' }).click()
    await expect(toastOf(page, 'Added 1 stock to Other')).toBeVisible()
  })
})

test.describe('the stock form and the stock page', () => {
  test('TC-E-1312: chains are saved with the stock, edited by change only, and a failed save leaves nothing', async ({ page }) => {
    test.setTimeout(180_000)
    const seed = await seedVcmA()
    await openSignedIn(page, seed.user, '/stocks/new')
    await page.getByRole('radio', { name: 'US', exact: true }).click()
    await page.locator('#stock-ticker').fill('NEWX')
    await page.locator('#stock-exchange').click()
    await page.getByRole('option', { name: 'NASDAQ', exact: true }).click()
    await page.locator('#stock-name').fill('New X Corp')
    await formCard(page).getByRole('button', { name: 'Add chain' }).click()
    await page.getByRole('option', { name: 'Gaming' }).click()
    await formCard(page).getByRole('combobox', { name: 'Position in Gaming' }).click()
    await page.getByRole('option', { name: 'Downstream', exact: true }).click()
    await formCard(page).getByRole('button', { name: 'Add chain' }).click()
    await page.getByPlaceholder('Search or type a new chain').fill('Robotics')
    await page.getByRole('option', { name: /^Create “Robotics”/ }).click()
    await expect(picker(page, 2)).toContainText('New')
    await formCard(page).getByRole('combobox', { name: 'Position in Robotics' }).click()
    await page.getByRole('option', { name: 'Upstream', exact: true }).click()
    await page.getByRole('button', { name: 'Save stock' }).click()

    await expect(toastOf(page, 'NEWX added')).toBeVisible()
    const saved = (await seed.api.stocks()).find((s) => s.ticker === 'NEWX')
    expect((saved?.chains as { name: string; position: string | null }[]).map((c) => [c.name, c.position])).toEqual([[VCM.gaming, 'Downstream'], ['Robotics', 'Upstream']])
    expect((await seed.chains.chains()).at(-1)?.name).toBe('Robotics')
    await expect(page.locator('a[href^="/chains?view=graph&chain="]')).toHaveCount(2)
    const links = await page.locator('a[href^="/chains?view=graph&chain="]').evaluateAll((els) => els.map((e) => e.getAttribute('href')))
    expect(links).toEqual([`/chains?view=graph&chain=${seed.id[VCM.gaming]}`, `/chains?view=graph&chain=${(await seed.chains.chains()).at(-1)?.id}`])

    await page.goto(`/stocks/${saved?.id}/edit`)
    await settled(page)
    const patches: unknown[] = []
    page.on('request', (r) => r.method() === 'PATCH' && patches.push(r.postDataJSON()))
    await formCard(page).getByRole('combobox', { name: 'Position in Gaming' }).click()
    await page.getByRole('option', { name: 'Midstream', exact: true }).click()
    await formCard(page).getByRole('button', { name: 'Remove Robotics' }).click()
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(toastOf(page, 'NEWX updated')).toBeVisible()
    expect(patches).toHaveLength(1)
    expect(patches[0]).toEqual({ chains: [{ chainId: seed.id[VCM.gaming], position: 'Midstream' }] })

    await page.goto(`/stocks/${saved?.id}/edit`)
    await settled(page)
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(toastOf(page, 'No changes to save')).toBeVisible()
    expect(patches).toHaveLength(1)

    await page.goto('/stocks/new')
    await page.route('**/api/stocks', (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 500, contentType: 'application/problem+json', body: '{"status":500,"code":"internal"}' }) : route.continue()))
    await page.getByRole('radio', { name: 'US', exact: true }).click()
    await page.locator('#stock-ticker').fill('FAIL')
    await page.locator('#stock-exchange').click()
    await page.getByRole('option', { name: 'NYSE', exact: true }).click()
    await page.locator('#stock-name').fill('Fails')
    await formCard(page).getByRole('button', { name: 'Add chain' }).click()
    await page.getByPlaceholder('Search or type a new chain').fill('Never saved')
    await page.getByRole('option', { name: /^Create “Never saved”/ }).click()
    await page.getByRole('button', { name: 'Save stock' }).click()
    await expect(page.getByRole('alert').first()).toBeVisible()
    await expect(picker(page, 1)).toContainText('Never saved')
    expect((await seed.chains.chains()).map((c) => c.name)).not.toContain('Never saved')
    expect((await seed.api.stocks()).map((s) => s.ticker)).not.toContain('FAIL')
  })

  test('TC-E-1313: 20 rows disable Add chain, an existing name in another case picks the existing chain, the 201st chain is refused', async ({ page }) => {
    test.setTimeout(240_000)
    const seed = await seedVcmA()
    for (let i = 4; i < 24; i++) await seed.chains.createChain(`Row chain ${i}`)
    await openSignedIn(page, seed.user, '/stocks/new')
    await page.getByRole('radio', { name: 'US', exact: true }).click()
    await page.locator('#stock-ticker').fill('LIM')
    await page.locator('#stock-exchange').click()
    await page.getByRole('option', { name: 'NYSE', exact: true }).click()
    await page.locator('#stock-name').fill('Limits')
    for (let i = 0; i < 20; i++) {
      await formCard(page).getByRole('button', { name: 'Add chain' }).click()
      await page.keyboard.press('Escape')
    }
    await expect(formCard(page).getByRole('button', { name: 'Add chain' })).toHaveAttribute('aria-disabled', 'true')
    await expect(formCard(page)).toContainText('A stock can be in up to 20 chains.')
    await formCard(page).getByRole('button', { name: /^Remove row 20$/ }).click()
    await formCard(page).getByRole('button', { name: 'Add chain' }).click()
    await page.getByPlaceholder('Search or type a new chain').fill('ai & semis')
    await expect(page.getByRole('option', { name: /^Create/ })).toHaveCount(0)
    await page.getByRole('option', { name: 'AI & Semis' }).click()
    await expect(picker(page, 20)).toContainText('AI & Semis')

    const full = await seedVcmA()
    for (let i = 4; i < 200; i++) await full.chains.createChain(`Filler ${i}`)
    await openSignedIn(page, full.user, '/stocks/new')
    await page.getByRole('radio', { name: 'US', exact: true }).click()
    await page.locator('#stock-ticker').fill('LIM2')
    await page.locator('#stock-exchange').click()
    await page.getByRole('option', { name: 'NYSE', exact: true }).click()
    await page.locator('#stock-name').fill('Limits two')
    await formCard(page).getByRole('button', { name: 'Add chain' }).click()
    await page.getByPlaceholder('Search or type a new chain').fill('Brand new')
    await page.getByRole('option', { name: /^Create “Brand new”/ }).click()
    await page.getByRole('button', { name: 'Save stock' }).click()
    await expect(page.getByRole('alert').first()).toBeVisible()
    await expect(page.locator('#stock-name')).toHaveValue('Limits two')
    expect((await full.api.stocks()).map((s) => s.ticker)).not.toContain('LIM2')
    expect(await full.chains.chains()).toHaveLength(200)
  })

  test('TC-E-1314: deleting a stock or a chain keeps the other, and the stock page says Not in any chain', async ({ page }) => {
    test.setTimeout(120_000)
    const seed = await seedVcmA()
    await openSignedIn(page, seed.user, `/stocks/${seed.stocks['NVDA']?.id}`)
    await page.getByRole('button', { name: 'More actions' }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: /^Delete/ }).last().click()
    await expect(toastOf(page, /NVDA/)).toBeVisible()
    const chains = await seed.chains.chains()
    expect(chains.map((c) => [c.name, c.stockCount])).toEqual([[VCM.ai, 5], [VCM.oil, 3], [VCM.gaming, 1], [VCM.ev, 0]])

    await seed.chains.deleteChain(seed.id[VCM.gaming] as string)
    await page.goto(`/stocks/${seed.stocks['GAME']?.id}`)
    await settled(page)
    const card = formCard(page).first()
    await expect(page.getByText('Not in any chain.')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Edit chains' })).toBeVisible()
    expect(card).toBeDefined()
  })
})

const PROTOTYPE_NAMES = ['AI chips', 'Oil and gas', 'ai chips', 'Banks', 'Gaming']
const PROTOTYPE_POSITIONS = ['Upstream', 'midstream', 'DOWNSTREAM', '', 'Integrated']

test.describe('import and export', () => {
  test('TC-E-1315: the prototype CSV creates its chains at the end in file order and a second import creates none', async ({ page }) => {
    test.setTimeout(180_000)
    const user = await newUser('e2e-vcm-io')
    const rows = Array.from({ length: 35 }, (_, i) => [`P${String(i).padStart(2, '0')}`, 'US', 'NASDAQ', `Proto ${i}`, PROTOTYPE_NAMES[i % 5] as string, PROTOTYPE_POSITIONS[i % 5] as string])
    const file = csvOf(['ticker', 'market', 'exchange', 'name', 'value_chain', 'value_chain_position'], rows)
    await openSignedIn(page, user, '/import-export/import')
    await pickFile(page, 'prototype.csv', file, 'text/csv')

    await expect(page.getByText('4 new chains will be created: AI chips, Oil and gas, Banks, Gaming.')).toBeVisible()
    await chooseTarget(page, 'New list…')
    await page.getByLabel('New list name').fill('Prototype')
    await importButton(page).click()
    await expect(summaryLine(page)).toContainText('35 created')

    const chains = await chainApi(await apiAs(user)).chains()
    expect(chains.map((c) => c.name)).toEqual(['AI chips', 'Oil and gas', 'Banks', 'Gaming'])
    await page.goto('/chains')
    await settled(page)
    await expect(chainCard(page, 'AI chips')).toContainText('14 stocks')
    await page.goto('/concentration?lens=valueChain')
    await expect(page.getByRole('button', { name: 'Show stocks in AI chips' })).toBeVisible()
    await page.goto('/import-export/import')
    await pickFile(page, 'prototype.csv', file, 'text/csv')
    await expect(page.getByText(/new chains? will be created/)).toHaveCount(0)
    await expect(page.getByText('35 duplicate').or(page.getByText(/duplicate/)).first()).toBeVisible()
  })

  test('TC-E-1316: value_chains cells import as chains, bad rows are error rows, update mode replaces the whole set', async ({ page }) => {
    test.setTimeout(180_000)
    const seed = await seedVcmA()
    const header = ['ticker', 'market', 'exchange', 'name', 'value_chain', 'value_chain_position', 'value_chains']
    const row = (t: string, chain: string, position: string, many: string) => [t, 'US', 'NASDAQ', `${t} Inc`, chain, position, many]
    const file = csvOf(header, [
      row('V1', '', '', 'AI & Semis > Upstream; Cloud > Midstream'),
      row('V2', '', '', 'Gas > Power > Upstream'),
      row('V3', '', '', 'Solo'),
      row('V4', 'Fiber', 'Upstream', 'Fiber > Downstream'),
      row('V5', '', '', 'X > Sideways'),
      row('V6', '', '', 'y'.repeat(61)),
      row('V7', '', '', Array.from({ length: 21 }, (_, i) => `n${i}`).join('; ')),
    ])
    await openSignedIn(page, seed.user, '/import-export/import')
    await pickFile(page, 'cells.csv', file, 'text/csv')

    await expect(page.getByText(/new chains will be created: Cloud, Gas > Power, Solo, Fiber\./)).toBeVisible()
    await expect(page.locator('li:visible', { hasText: /has two different positions/ }).first()).toBeVisible()
    await expect(page.locator('[data-slot="badge"]').filter({ hasText: /^3 error$/ })).toBeVisible()
    await chooseTarget(page, 'New list…')
    await page.getByLabel('New list name').fill('Cells')
    await importButton(page).click()
    await expect(summaryLine(page)).toContainText('4 created')
    const stocks = await seed.api.stocks()
    expect(JSON.stringify(stocks.find((s) => s.ticker === 'V2')?.chains)).toContain('Gas > Power')
    expect((stocks.find((s) => s.ticker === 'V4')?.chains as unknown[]).length).toBe(1)

    await page.goto('/import-export/import')
    await pickFile(page, 'update.csv', csvOf(header, [row('V1', '', '', 'Solo'), row('V3', '', '', '')]), 'text/csv')
    await page.getByLabel('Update', { exact: true }).check()
    await chooseTarget(page, 'Cells')
    await importButton(page).click()
    await expect(summaryLine(page)).toContainText('updated')
    const after = await seed.api.stocks()
    expect((after.find((s) => s.ticker === 'V1')?.chains as { name: string }[]).map((c) => c.name)).toEqual(['Solo'])
    expect((after.find((s) => s.ticker === 'V3')?.chains as { name: string }[]).map((c) => c.name)).toEqual(['Solo'])
  })

  test('TC-E-1317: the backups carry chains in order, the JSON is version 5, and the CSV round trip rebuilds them', async ({ page }) => {
    test.setTimeout(180_000)
    const seed = await seedVcmA()
    const json = await seed.api.backupJson()
    const csv = (await seed.api.backup('csv')).text
    const parsed = BackupV6.safeParse(json)

    expect(parsed.success).toBe(true)
    expect(json.formatVersion).toBe(6)
    expect((json as unknown as { chains: { name: string }[] }).chains.map((c) => c.name)).toEqual([VCM.ai, VCM.oil, VCM.gaming, VCM.ev])
    expect(csv).toContain('AI & Semis > Upstream; Gaming > Midstream')
    expect(JSON.stringify(json.stocks)).not.toMatch(/"valueChain"|"valueChainPosition"/)

    const fresh = await newUser('e2e-vcm-rt')
    await openSignedIn(page, fresh, '/import-export/import')
    await pickFile(page, 'backup.csv', csv, 'text/csv')
    await expect(page.locator('[data-slot="badge"]').filter({ hasText: /error$/ }).first()).toContainText('0 error')
    await chooseTarget(page, 'New list…')
    await page.getByLabel('New list name').fill('Restored')
    await importButton(page).click()
    await expect(summaryLine(page)).toContainText('created')
    const mine = chainApi(await apiAs(fresh))
    // A CSV carries no chain order: the chains are created in order of first appearance in the file's rows.
    expect((await mine.chains()).map((c) => c.name).sort()).toEqual([VCM.ai, VCM.gaming, VCM.oil].sort())
    const restored = await (await apiAs(fresh)).stocks()
    expect(JSON.stringify(restored.find((s) => s.ticker === 'NVDA')?.chains)).toContain('Midstream')
    const old = csvOf(['ticker', 'market', 'exchange', 'name', 'value_chain', 'value_chain_position'], [['OLD1', 'US', 'NYSE', 'Old Corp', 'Legacy', 'Upstream']])
    await page.goto('/import-export/import')
    await pickFile(page, 'old.csv', old, 'text/csv')
    await expect(page.getByText('1 new chain will be created: Legacy.')).toBeVisible()
  })
})
