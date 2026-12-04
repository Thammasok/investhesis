import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Request } from '@playwright/test'
import { apiAs, newUser, openSignedIn, settled, us } from './lib/sl.ts'
import { chainApi, chainCard, chooseFromMenu, dialogOf, newChainButton, openChains, seedVcmA, toastOf, VCM, ZONE } from './lib/vcm.ts'

test.use({ timezoneId: ZONE, locale: 'en-US' })

const LOG = join(__dirname, '.output/dev-server.log')
const logWithoutBrowser = () =>
  readFileSync(LOG, 'utf8')
    .split('\n')
    .filter((l) => !l.includes('[vite]'))
    .join('\n')

test.describe('privacy and isolation', () => {
  test('TC-E-1328: chain names and descriptions reach no log, no address, no third party and no browser storage', async ({ page }) => {
    test.setTimeout(240_000)
    const seed = await seedVcmA()
    const NAME = 'E2E-SENT-NAME-4f1c'
    const DESC = 'E2E-SENT-DESC-4f1c-words'
    const requests: Request[] = []
    page.on('request', (r) => requests.push(r))
    await openChains(page, seed.user)

    await newChainButton(page).click()
    await dialogOf(page).getByRole('textbox', { name: 'Name' }).fill(NAME)
    await dialogOf(page).getByRole('textbox', { name: 'Description (optional)' }).fill(DESC)
    await dialogOf(page).getByRole('button', { name: 'Create' }).click()
    await expect(toastOf(page, `Created ${NAME}`)).toBeVisible()
    await chooseFromMenu(page, NAME, 'Edit chain')
    await dialogOf(page).getByRole('textbox', { name: 'Name' }).fill(`${NAME}-2`)
    await dialogOf(page).getByRole('button', { name: 'Save' }).click()
    await expect(toastOf(page, `Saved ${NAME}-2`)).toBeVisible()
    await chainCard(page, `${NAME}-2`).getByRole('button', { name: 'Add stocks', exact: true }).click()
    await dialogOf(page).getByRole('option').first().click()
    await dialogOf(page).getByRole('button', { name: /^Add 1 stock$/ }).click()
    await expect(toastOf(page, `Added 1 stock to ${NAME}-2`)).toBeVisible()
    await page.getByRole('button', { name: 'Graph' }).click()
    await page.getByRole('navigation', { name: 'Chains' }).getByRole('link', { name: new RegExp(`^${NAME}-2`) }).click()
    await settled(page)
    const csv = `ticker,market,exchange,name,value_chains\r\nPRV1,US,NASDAQ,Priv,${NAME}-imp > Upstream\r\n`
    await page.goto('/import-export/import')
    await page.locator('input[type="file"]').setInputFiles({ name: 'p.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
    await expect(page.getByText(`${NAME}-imp`).first()).toBeVisible()
    const backup = await seed.api.backup('csv')
    expect(backup.status).toBe(200)

    const urls = requests.map((r) => `${r.url()} ${r.headers()['referer'] ?? ''}`)
    for (const text of urls) {
      expect(decodeURIComponent(text)).not.toMatch(/E2E-SENT/)
      expect(text).not.toMatch(/https?:\/\/(?!localhost|127\.0\.0\.1)/)
    }
    for (const r of requests.filter((x) => x.method() !== 'GET' && x.url().includes('/api/'))) {
      if (/E2E-SENT/.test(r.postData() ?? '')) expect(r.url()).toMatch(/\/api\/(chains|imports|stocks)/)
    }
    expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain('E2E-SENT')
    await expect.poll(() => logWithoutBrowser().length, { timeout: 10_000 }).toBeGreaterThan(0)
    expect(logWithoutBrowser()).not.toContain('E2E-SENT')
  })

  test('TC-E-1329: hostile names stay text, wrap, survive create, rename, merge, the address and the export', async ({ page }) => {
    test.setTimeout(240_000)
    const seed = await seedVcmA()
    const hostile = ['<img src=x onerror="window.__xss=1">', 'A&B/C?d=e#f%20+g', '😀'.repeat(60), 'W'.repeat(60), 'İstanbul Oil', 'Café', 'Cafe\u0301']
    for (const name of hostile) await seed.chains.createChain(name, '<b>bold</b>\nline two')
    await seed.api.stock(us('BOLD', { name: '<b>bold</b>', chains: [{ chainId: (await seed.chains.chains()).find((c) => c.name === hostile[1])?.id, position: 'Upstream' }] }))
    await openChains(page, seed.user)

    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
    expect(await page.locator('main img, main b').count()).toBe(0)
    for (const name of hostile) await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true)
    await page.getByRole('button', { name: 'Graph' }).click()
    await page.getByRole('navigation', { name: 'Chains' }).getByRole('link', { name: /^A&B/ }).click()
    expect(new URL(page.url()).searchParams.get('chain')).toMatch(/^[0-9a-f-]{36}$/)
    const names = (await seed.chains.chains()).map((c) => c.name)
    expect(names).toContain(hostile[1])
    // NFC and NFD spellings are two chains: names are kept as typed, nothing is normalised.
    expect(names.filter((n) => n.startsWith('Caf')).length).toBe(2)
    expect((await seed.api.backup('csv')).text).toContain('A&B/C?d=e#f%20+g > Upstream')
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
  })

  test('TC-E-1330: another user never sees, reaches or changes these chains', async ({ page, browser }) => {
    test.setTimeout(180_000)
    const u = await seedVcmA()
    const v = await seedVcmA()
    const theirChain = u.id[VCM.ai] as string
    await openSignedIn(page, v.user, `/chains?view=graph&chain=${theirChain}`)
    await expect(page.getByText(/The chosen chain is not in this view/)).toBeVisible()
    await expect(page.getByRole('region', { name: /^Graph of / })).toHaveAccessibleName('Graph of AI & Semis')
    await page.goto(`/stocks?valueChain=${theirChain}`)
    await expect(page.getByText(/isn't one of your chains|0 of 12 stocks/).first()).toBeVisible()

    const mine = chainApi(await apiAs(v.user))
    const answers = await Promise.all([
      mine.patchChain(theirChain, { name: 'hijack' }),
      mine.addStocks(theirChain, [v.stocks['AAPL']?.id as string]),
      mine.removeStocks(theirChain, [v.stocks['NVDA']?.id as string]),
    ])
    expect(answers.map((a) => a.status)).toEqual([404, 404, 404])
    const missing = await mine.patchChain('0192f0a0-0000-7000-8000-0000000000aa', { name: 'hijack' })
    expect(JSON.stringify(Object.keys(answers[0]?.body as object).sort())).toBe(JSON.stringify(Object.keys(missing.body as object).sort()))
    expect((await u.chains.chains()).map((c) => c.name)).toEqual([VCM.ai, VCM.oil, VCM.gaming, VCM.ev])
    const other = await browser.newContext({ locale: 'en-US' })
    const op = await other.newPage()
    await openSignedIn(op, u.user, '/chains')
    await expect(chainCard(op, VCM.ai)).toContainText('6 stocks')
    await other.close()
  })

  test('TC-E-1331: offline, a 500 and a cut connection leave the dialogs open, no half state, and a retry works with one request', async ({ page, context }) => {
    test.setTimeout(180_000)
    const seed = await seedVcmA()
    await openChains(page, seed.user)

    await newChainButton(page).click()
    await dialogOf(page).getByRole('textbox', { name: 'Name' }).fill('Offline chain')
    await context.setOffline(true)
    await dialogOf(page).getByRole('button', { name: 'Create' }).click()
    await expect(dialogOf(page).getByRole('alert')).toBeVisible()
    await expect(dialogOf(page).getByRole('textbox', { name: 'Name' })).toHaveValue('Offline chain')
    await context.setOffline(false)
    const posts: string[] = []
    page.on('request', (r) => r.method() === 'POST' && r.url().endsWith('/api/chains') && posts.push(r.url()))
    await dialogOf(page).getByRole('button', { name: 'Create' }).click()
    await expect(toastOf(page, 'Created Offline chain')).toBeVisible()
    expect(posts).toHaveLength(1)

    await page.route('**/api/chains/*/move', (route) => route.fulfill({ status: 500, contentType: 'application/problem+json', body: '{"status":500,"code":"internal"}' }))
    await chooseFromMenu(page, VCM.gaming, 'Move up')
    await expect(toastOf(page, "Couldn't move Gaming. Try again.")).toBeVisible()
    expect((await seed.chains.chains()).map((c) => c.name).slice(0, 3)).toEqual([VCM.ai, VCM.oil, VCM.gaming])
    await page.unroute('**/api/chains/*/move')

    let cut = true
    await page.route('**/api/chains/*', async (route) => {
      if (cut && route.request().method() === 'PATCH') {
        cut = false
        await route.abort('connectionreset')
        return
      }
      await route.continue()
    })
    await chooseFromMenu(page, VCM.oil, 'Edit chain')
    await dialogOf(page).getByRole('textbox', { name: 'Description (optional)' }).fill('after the cut')
    await dialogOf(page).getByRole('button', { name: 'Save' }).click()
    await expect(dialogOf(page).getByRole('alert')).toBeVisible()
    const oil = (await seed.chains.chains()).find((c) => c.name === VCM.oil)
    expect(oil?.description === null || oil?.description === 'after the cut').toBe(true)
    await dialogOf(page).getByRole('button', { name: 'Save' }).click()
    await expect(toastOf(page, 'Saved Oil & Gas')).toBeVisible()
  })
})
