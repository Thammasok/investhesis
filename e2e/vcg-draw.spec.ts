import { expect, test, type Page, type Request } from '@playwright/test'
import { openSheet, closeSheet, pick, searchBox } from './lib/sfe.ts'
import { openSignedIn, settled, toast } from './lib/sl.ts'
import { chainCard, chainSummary, laneIn, ZONE } from './lib/vc.ts'
import { box, gnav, gpick, gview, openGraph, scaleOf, seedChainsDataset, seedVcgD, stage, stageFigures, stockValues, viewMode, inside } from './lib/vcg.ts'
import { chainIdOf, pickScope } from './lib/vc.ts'

test.use({ timezoneId: ZONE })

const apiRequests = (page: Page) => {
  const seen: Request[] = []
  page.on('request', (r) => new URL(r.url()).pathname.startsWith('/api/') && seen.push(r))
  return seen
}
const search = (page: Page) => new URL(page.url()).search

test('TC-E-1100: Graph draws the first chain with its stages, nodes, arrows and every figure of VC-A', async ({ page }) => {
  test.setTimeout(120_000)
  const seed = await seedChainsDataset()
  const errors: string[] = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await openSignedIn(page, seed.user, '/stocks')
  await settled(page)
  await page.getByRole('link', { name: 'Value chains' }).first().click()
  await expect(page.getByRole('heading', { level: 1, name: 'Value chains' })).toBeVisible()
  const started = Date.now()
  await viewMode(page, 'Graph').click()
  await expect(gview(page)).toHaveAccessibleName('Graph of AI & Semis')
  await expect(page.locator('.react-flow__node-stock')).toHaveCount(6)
  await expect.poll(() => scaleOf(page)).toBeGreaterThan(0.2)
  const drawn = Date.now() - started
  console.log(`TC-E-1100 Graph drawn and fitted in ${drawn} ms (first load of the chunk included)`)
  expect(drawn).toBeLessThan(2000)
  expect(search(page)).toBe('?view=graph')

  await expect(gnav(page).getByRole('link')).toHaveText(['AI & Semis6 stocks · 4 held', 'Oil & Gas3 stocks · 2 held'])
  await expect(gpick(page, 'AI & Semis')).toHaveAttribute('aria-current', 'true')
  const [up, mid, down] = await Promise.all([box(stage(page, 'Upstream')), box(stage(page, 'Midstream')), box(stage(page, 'Downstream'))])
  expect(up.x + up.width).toBeLessThanOrEqual(mid.x)
  expect(mid.x + mid.width).toBeLessThanOrEqual(down.x)
  const integrated = await box(stage(page, /^Integrated/))
  expect(integrated.y).toBeGreaterThanOrEqual(up.y + up.height)
  expect(integrated.width).toBeGreaterThan(up.width * 2.5)
  await expect(page.locator('.react-flow__edge')).toHaveCount(2)
  await expect(gview(page).locator('[data-slot="badge"]', { hasText: /^Held$/ })).toHaveCount(4)
  const figures = await stageFigures(gview(page))
  expect(figures).toMatchObject({
    Upstream: '2 stocks · 1 held · ฿62,050.00 · 35.4%',
    Midstream: '2 stocks · 2 held · ฿58,400.00 · 33.3%',
    Downstream: '1 stock · 1 held · ฿54,750.00 · 31.3%',
  })
  await expect(chainSummary(page.getByRole('region', { name: 'AI & Semis', exact: true }))).toHaveText('6 stocks · 4 held · ฿175,200.00')
  expect(errors).toEqual([])
})

test('TC-E-1101: every figure is identical in Lanes and Graph, for all, held and TH', async ({ page }) => {
  test.setTimeout(240_000)
  const seed = await seedChainsDataset()
  const snapshot = async (view: 'lanes' | 'graph', title: string, scopeQuery: string) => {
    const chainKey = encodeURIComponent(title.toLowerCase())
    await openSignedIn(page, seed.user, view === 'graph' ? `/chains?view=graph&chain=${chainKey}${scopeQuery}` : `/chains?${scopeQuery.replace(/^&/, '')}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Value chains' })).toBeVisible()
    await settled(page)
    const card = page.getByRole('region', { name: title, exact: true })
    await expect(card).toBeVisible()
    if (view === 'graph') await expect(gview(page)).toHaveAccessibleName(`Graph of ${title}`)
    const root = view === 'graph' ? gview(page) : card
    return { total: await chainSummary(card).textContent(), stages: await stageFigures(root), values: await stockValues(root) }
  }
  for (const scopeQuery of ['', '&scope=held', '&market=TH']) {
    for (const title of ['AI & Semis', 'Oil & Gas']) {
      if (scopeQuery === '&market=TH' && title === 'AI & Semis') continue
      const lanes = await snapshot('lanes', title, scopeQuery)
      const graph = await snapshot('graph', title, scopeQuery)
      expect(graph, `${title} ${scopeQuery}`).toEqual(lanes)
    }
  }
})

test('TC-E-1102: picks write the address with replace, survive reload and a second context, and Back leaves the page', async ({ page, browser }) => {
  test.setTimeout(180_000)
  const seed = await seedChainsDataset()
  await openSignedIn(page, seed.user, '/stocks')
  await settled(page)
  await page.getByRole('link', { name: 'Value chains' }).first().click()
  await viewMode(page, 'Graph').click()
  await expect(gview(page)).toHaveAccessibleName('Graph of AI & Semis')
  await gpick(page, 'Oil & Gas').click()
  await expect(gview(page)).toHaveAccessibleName('Graph of Oil & Gas')
  // v2.0: the address holds the chain id (an old name or key is still read, below)
  expect(search(page)).toBe(`?view=graph&chain=${await chainIdOf(seed.api, 'Oil & Gas')}`)
  await page.reload()
  await expect(gview(page)).toHaveAccessibleName('Graph of Oil & Gas')
  const second = await (await browser.newContext({ locale: 'en-US', timezoneId: ZONE })).newPage()
  await openSignedIn(second, seed.user, '/chains?view=graph&chain=oil%20%26%20gas')
  await expect(gview(second)).toHaveAccessibleName('Graph of Oil & Gas')
  await second.context().close()

  await gpick(page, 'AI & Semis').click()
  await expect(gview(page)).toHaveAccessibleName('Graph of AI & Semis')
  expect(search(page)).toBe('?view=graph')
  await expect(gpick(page, 'AI & Semis')).toHaveAttribute('aria-current', 'true')
  await page.goBack()
  await expect(page).toHaveURL(/\/stocks$/)
  await page.goForward()
  await expect(page).toHaveURL(/\/chains\?view=graph$/)
  await expect(gpick(page, 'AI & Semis')).toHaveAttribute('aria-current', 'true')
})

test('TC-E-1103: odd addresses fall back with one note each and the address is not rewritten', async ({ page }) => {
  test.setTimeout(180_000)
  const seed = await seedChainsDataset()
  const open = async (query: string) => {
    await openSignedIn(page, seed.user, `/chains${query}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Value chains' })).toBeVisible()
    await settled(page)
  }
  await open('?view=tree&scope=held')
  await expect(viewMode(page, 'Lanes')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Unknown view "tree", showing lanes.')).toHaveCount(1)
  await expect(page.getByRole('combobox', { name: 'Scope' })).toContainText('Held stocks')
  expect(search(page)).toBe('?view=tree&scope=held')

  await open('?view=graph&chain=ev')
  await expect(gview(page)).toHaveAccessibleName('Graph of AI & Semis')
  await expect(page.getByText('The chosen chain is not in this view. Showing AI & Semis.')).toHaveCount(1)
  expect(search(page)).toBe('?view=graph&chain=ev')

  await open('?view=graph&chain=ai%20%26%20semis&utm_source=mail')
  await expect(gview(page)).toHaveAccessibleName('Graph of AI & Semis')
  await expect(page.getByText(/not in this view|Unknown/)).toHaveCount(0)

  await open('?view=graph&scope=does-not-exist&chain=ev')
  await expect(page.getByText('That list no longer exists. Showing all stocks.')).toHaveCount(1)
  await expect(page.getByText(/The chosen chain is not in this view/)).toHaveCount(1)
  await gpick(page, 'Oil & Gas').click()
  await expect(page.getByText(/The chosen chain is not in this view/)).toHaveCount(0)
})

test('TC-E-1104: scope, filters, search and picks send no request and keep the chain while it is in view', async ({ page }) => {
  test.setTimeout(180_000)
  const seed = await seedChainsDataset()
  await openGraph(page, seed.user, '&chain=oil%20%26%20gas')
  const seen = apiRequests(page)
  await pickScope(page, /^Held stocks/)
  await expect(gview(page)).toHaveAccessibleName('Graph of Oil & Gas')
  await pickScope(page, /^Core/)
  await expect(gview(page)).toHaveAccessibleName('Graph of Oil & Gas')
  await openSheet(page)
  await pick(page, 'Market', /^TH, /)
  await closeSheet(page)
  expect(new URLSearchParams(search(page)).get('chain')).toBe('oil & gas')
  await searchBox(page).fill('ptt')
  await expect(gview(page)).toHaveAccessibleName('Graph of Oil & Gas')
  await page.getByRole('button', { name: 'Clear all' }).first().click()
  await pickScope(page, /^All stocks/)
  await searchBox(page).fill('nvda')
  await expect(page.getByText(/The chosen chain is not in this view/)).toBeVisible()
  expect(new URLSearchParams(search(page)).get('chain')).toBe('oil & gas')
  await page.getByRole('button', { name: 'Clear all' }).first().click()
  await expect(gview(page)).toHaveAccessibleName('Graph of Oil & Gas')
  await gpick(page, 'AI & Semis').click()
  await viewMode(page, 'Lanes').click()
  // A click on Graph is ignored while Graph still shows as pressed (by design), so wait until the switch has taken
  // Lanes; under load the second click came before that and the page stayed on Lanes.
  await expect(viewMode(page, 'Lanes')).toHaveAttribute('aria-pressed', 'true')
  await viewMode(page, 'Graph').click()
  await expect(gview(page)).toBeVisible()
  expect(seen.map((r) => `${r.method()} ${new URL(r.url()).pathname}`)).toEqual([])
})

test('TC-E-1105: the layout geometry holds for wide, empty, solo and normal chains', async ({ page }) => {
  test.setTimeout(240_000)
  const d = await seedVcgD()
  await seedChainsDataset(undefined, d.user)
  const open = async (key: string) => {
    await openGraph(page, d.user, `&chain=${key}`)
  }
  const geometry = async () => {
    const names = ['Upstream', 'Midstream', 'Downstream']
    const b = await Promise.all(names.map((n) => box(stage(page, n))))
    expect(Math.abs(b[0]!.y - b[1]!.y)).toBeLessThan(1.5)
    expect(Math.abs(b[1]!.y - b[2]!.y)).toBeLessThan(1.5)
    expect(Math.abs(b[0]!.height - b[2]!.height)).toBeLessThan(1.5)
    const gap1 = b[1]!.x - (b[0]!.x + b[0]!.width)
    const gap2 = b[2]!.x - (b[1]!.x + b[1]!.width)
    expect(Math.abs(gap1 - gap2)).toBeLessThan(2)
    return b
  }
  await open('wide')
  const wide = await geometry()
  const integrated = stage(page, /Integrated/)
  const ib = await box(integrated)
  expect(ib.y).toBeGreaterThan(wide[0]!.y + wide[0]!.height)
  expect(Math.abs(ib.width - (wide[2]!.x + wide[2]!.width - wide[0]!.x))).toBeLessThan(2)
  const nb = await box(stage(page, 'No position'))
  expect(nb.y).toBeGreaterThan(ib.y + ib.height)
  expect(Math.abs(nb.width - ib.width)).toBeLessThan(2)
  const rows = await page.evaluate(() => {
    const ys = new Set<number>()
    const xs = new Set<number>()
    for (const l of document.querySelectorAll('.react-flow__node-stock a[href*="/stocks/"]')) {
      const t = (l.textContent ?? '').trim()
      if (/^I[1-7]/.test(t)) {
        const r = l.getBoundingClientRect()
        ys.add(Math.round(r.y / 10))
        xs.add(Math.round(r.x / 10))
      }
    }
    return [xs.size, ys.size]
  })
  expect(rows).toEqual([3, 3])

  await open('unplaced')
  await geometry()
  for (const n of ['Upstream', 'Midstream', 'Downstream']) await expect(stage(page, n)).toContainText('No stocks')
  await expect(page.locator('.react-flow__edge')).toHaveCount(2)
  await expect(stage(page, 'No position')).toBeVisible()
  await expect(stage(page, /Integrated/)).toHaveCount(0)

  await open('solo')
  await geometry()
  await expect(stage(page, /Integrated/)).toHaveCount(0)
  await expect(stage(page, 'No position')).toHaveCount(0)

  await open('oil%20%26%20gas')
  await geometry()
  await expect(stage(page, 'Downstream')).toContainText('No stocks')
  await expect(page.locator('.react-flow__edge')).toHaveCount(2)
  // the arrows join the right edge of one stage to the left edge of the next
  const ends = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.react-flow__edge-path')).map((p) => {
      const b = (p as SVGGeometryElement).getBoundingClientRect()
      return [Math.round(b.left), Math.round(b.right)]
    }),
  )
  const up = await box(stage(page, 'Upstream'))
  const mid = await box(stage(page, 'Midstream'))
  expect(Math.abs(ends[0]![0]! - (up.x + up.width))).toBeLessThan(6)
  expect(Math.abs(ends[0]![1]! - mid.x)).toBeLessThan(10)
  await expect(page.locator('.react-flow__edge')).toHaveCount(2)
})

test('TC-E-1106: a node opens its stock page, Back restores the chain, and Set position leads to the edit form', async ({ page }) => {
  test.setTimeout(180_000)
  const seed = await seedChainsDataset()
  await openGraph(page, seed.user)
  const chainAddress = page.url()
  await gview(page).getByRole('link', { name: /^ASML / }).click()
  await expect(page).toHaveURL(new RegExp(`/stocks/${seed.stocks['ASML']?.id}$`))
  await page.goBack()
  await expect(gview(page)).toHaveAccessibleName('Graph of AI & Semis')
  expect(page.url()).toBe(chainAddress)
  await gview(page).getByRole('link', { name: /^TSM / }).focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(`/stocks/${seed.stocks['TSM']?.id}$`))
  await page.goBack()
  await gpick(page, 'Oil & Gas').click()
  await expect(gview(page)).toHaveAccessibleName('Graph of Oil & Gas')
  await page.getByRole('link', { name: 'Set position of BCP' }).click()
  await expect(page).toHaveURL(new RegExp(`/stocks/${seed.stocks['BCP']?.id}/edit$`))
  await page.getByRole('combobox', { name: /^Position in / }).click()
  await page.getByRole('option', { name: 'Downstream', exact: true }).click()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(toast(page, /updated/i).first()).toBeVisible()
  await openGraph(page, seed.user, '&chain=oil%20%26%20gas')
  await expect(stage(page, 'Downstream')).toContainText('1 stock')
  const bcp = gview(page).getByRole('link', { name: /^BCP / })
  await expect(bcp).toBeVisible()
  expect(inside(await box(bcp), await box(stage(page, 'Downstream')))).toBe(true)
  await expect(stage(page, 'No position')).toHaveCount(0)
})
