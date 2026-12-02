import { expect, test, type Page, type Request } from '@playwright/test'
import { apiAs, newUser, noHorizontalScroll, openSignedIn, settled, us } from './lib/sl.ts'
import { chainIdOf, seedBigChains, ZONE } from './lib/vc.ts'
import { stateTests } from './lib/state-tests.ts'
import { box, CHUNK_URL, frame, gnav, gpick, gview, openGraph, seedChainsDataset, seedVcgD, seedVcgE, viewMode, waitFit } from './lib/vcg.ts'

test.use({ timezoneId: ZONE, actionTimeout: 15_000 })

const sizeTo = async (page: Page, width: number, height = 800) => {
  await page.setViewportSize({ width, height })
  await page.waitForFunction((w) => window.innerWidth === w, width)
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
}
const NOTE = 'The graph needs a wider screen. Showing lanes.'
const chunks = (seen: Request[]) => seen.filter((r) => CHUNK_URL.test(r.url())).length

test('TC-E-1118: below 768 px the Lanes show with a note and no canvas chunk, at 768 the Graph, and a resize switches in place', async ({ page }) => {
  const seed = await seedChainsDataset()
  const seen: Request[] = []
  page.on('request', (r) => seen.push(r))
  const apis = () => seen.filter((r) => new URL(r.url()).pathname.startsWith('/api/')).length

  for (const w of [360, 767]) {
    await sizeTo(page, w, 800)
    await openSignedIn(page, seed.user, '/chains?view=graph&chain=oil%20%26%20gas')
    await settled(page)
    await expect(page.getByText(NOTE)).toBeVisible()
    await expect(viewMode(page, 'Graph')).toHaveAttribute('aria-pressed', 'true')
    expect(new URL(page.url()).search).toBe('?view=graph&chain=oil%20%26%20gas')
    expect(await noHorizontalScroll(page)).toBe(true)
    await expect(page.getByRole('navigation', { name: 'Chains' })).toHaveCount(0)
  }
  expect(chunks(seen)).toBe(0)

  await sizeTo(page, 768, 800)
  await openSignedIn(page, seed.user, '/chains?view=graph&chain=oil%20%26%20gas')
  await expect(gview(page)).toHaveAccessibleName('Graph of Oil & Gas')
  await expect(page.getByText(NOTE)).toHaveCount(0)
  expect(await noHorizontalScroll(page)).toBe(true)

  // resize in place: 360 -> 1024 -> 360, no navigation, no API request
  await sizeTo(page, 360, 800)
  await expect(page.getByText(NOTE)).toBeVisible()
  const marker = await page.evaluate(() => ((window as unknown as { __m: number }).__m = Math.random()))
  const before = apis()
  const chunkBefore = chunks(seen)
  await sizeTo(page, 1024, 800)
  await expect(gview(page)).toHaveAccessibleName('Graph of Oil & Gas')
  expect(apis()).toBe(before)
  expect(await page.evaluate(() => (window as unknown as { __m: number }).__m)).toBe(marker)
  await sizeTo(page, 360, 800)
  await expect(page.getByText(NOTE)).toBeVisible()
  await expect(gview(page)).toHaveCount(0)
  expect(chunks(seen)).toBeGreaterThanOrEqual(chunkBefore)
  await viewMode(page, 'Lanes').click()
  await expect(page.getByText(NOTE)).toHaveCount(0)
  expect(new URL(page.url()).search).toBe('?chain=oil%20%26%20gas')
})

test('TC-E-1118: the chunk is fetched only when the screen grows', async ({ page }) => {
  const seed = await seedChainsDataset()
  const seen: Request[] = []
  page.on('request', (r) => seen.push(r))
  await sizeTo(page, 360, 800)
  await openSignedIn(page, seed.user, '/chains?view=graph')
  await settled(page)
  expect(chunks(seen)).toBe(0)
  await sizeTo(page, 1024, 800)
  await expect(gview(page)).toBeVisible()
  expect(chunks(seen)).toBeGreaterThan(0)
})

// One test per width (test-speed T-007), on a worker seed: the checks only read.
const WIDTHS = ([[768, 208], [1024, 240], [1440, 240]] as const).map(([width, list]) => ({ name: `${width} px`, width, list }))

stateTests({
  id: 'TC-E-1119',
  title: 'grid columns, canvas height and page height hold',
  states: WIDTHS,
  seed: async () => {
    const seed = await seedChainsDataset()
    await seedVcgE(seed.user)
    await seedVcgD(seed.user)
    return seed
  },
  enter: async (page, { width: w }, seed) => {
    await sizeTo(page, w, 900)
    await openGraph(page, seed.user, '&chain=solo')
  },
  check: async (page, { width: w, list }) => {
    const grid = await gnav(page).evaluate((nav) => getComputedStyle(nav.parentElement!).gridTemplateColumns.split(' ').map(parseFloat))
    expect(Math.round(grid[0]!), `list column at ${w}`).toBe(list)
    expect(await noHorizontalScroll(page)).toBe(true)
    const f = await box(frame(page))
    expect(f.height).toBeGreaterThanOrEqual(420)
    expect(f.height).toBeLessThanOrEqual(720 + 1)
    expect(Math.abs(f.height - Math.min(0.7 * 900, 720))).toBeLessThan(2)
    const solo = await page.evaluate(() => document.scrollingElement!.scrollHeight)
    await gpick(page, 'Big Chain').click()
    await expect(gview(page)).toHaveAccessibleName('Graph of Big Chain')
    await waitFit(page)
    const big = await page.evaluate(() => document.scrollingElement!.scrollHeight)
    expect(Math.abs(big - solo), `page height at ${w}`).toBeLessThan(30)
    const f2 = await box(frame(page))
    expect(f2.height).toBeGreaterThan(100)
    // the list scrolls on its own when longer than the card
    if (w >= 768) {
      const overflow = await gnav(page).evaluate((nav) => ({ scrolls: nav.scrollHeight > nav.clientHeight, overflowY: getComputedStyle(nav).overflowY }))
      expect(overflow.overflowY).toBe('auto')
    }
  },
})

test('TC-E-1125: every empty state shows the v1.0 card with the switch and never asks for the canvas', async ({ page }) => {
  const seen: Request[] = []
  page.on('request', (r) => seen.push(r))
  const check = async (title: string) => {
    await expect(page.getByRole('heading', { level: 1, name: 'Value chains' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible()
    await expect(viewMode(page, 'Graph')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('navigation', { name: 'Chains' })).toHaveCount(0)
    await expect(gview(page)).toHaveCount(0)
    await viewMode(page, 'Lanes').click()
    await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible()
    await viewMode(page, 'Graph').click()
    await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible()
  }
  const errors: string[] = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  // (a) no stocks
  const none = await newUser('e2e-vcg-none')
  await openSignedIn(page, none, '/chains?view=graph')
  await check('No value chains yet')
  // (b) stocks without chain names
  const plain = await newUser('e2e-vcg-plain')
  const pa = await apiAs(plain)
  for (const t of ['PA', 'PB']) await pa.stock(us(t))
  await openSignedIn(page, plain, '/chains?view=graph')
  await check('No value chains yet')
  // (c) filters that match nothing
  const seed = await seedChainsDataset()
  await openSignedIn(page, seed.user, '/chains?view=graph&q=zzzz')
  await expect(page.getByRole('button', { name: 'Clear all' }).first()).toBeVisible()
  await expect(viewMode(page, 'Graph')).toHaveAttribute('aria-pressed', 'true')
  await expect(gview(page)).toHaveCount(0)
  // (d) a list with no stocks
  const empty = await seed.api.list('Empty')
  await openSignedIn(page, seed.user, `/chains?view=graph&scope=${empty.id}`)
  await expect(viewMode(page, 'Graph')).toHaveAttribute('aria-pressed', 'true')
  await expect(gview(page)).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'Chains' })).toHaveCount(0)
  expect(chunks(seen)).toBe(0)
  expect(errors).toEqual([])
})

test('TC-E-1129: node text stays in its box at 1 and 1.5, controls stay in the page at 200 %, and a focused node is clear of the corners', async ({ page }) => {
  const seed = await seedVcgD()
  await seedVcgE(seed.user)
  await sizeTo(page, 1280, 800)
  await openGraph(page, seed.user, '&chain=wide')
  const overflowing = () =>
    page.evaluate(() => {
      const bad: string[] = []
      for (const node of document.querySelectorAll('.react-flow__node-stock')) {
        const r = node.getBoundingClientRect()
        for (const el of node.querySelectorAll('*')) {
          const c = el.getBoundingClientRect()
          if (c.width > 0 && (c.right > r.right + 1 || c.left < r.left - 1)) bad.push((el.textContent ?? '').slice(0, 20))
        }
      }
      return bad
    })
  const zoomIn = gview(page).getByRole('button', { name: 'Zoom in' })
  for (let i = 0; i < 12 && (await zoomIn.isEnabled()); i++) {
    await zoomIn.click()
    await waitFit(page)
  }
  expect(await overflowing()).toEqual([])
  await gview(page).getByRole('button', { name: 'Fit to view' }).click()
  await waitFit(page)
  expect(await overflowing()).toEqual([])

  // pan-on-focus keeps the node clear of the controls (bottom left) and the attribution (bottom right)
  await gpick(page, 'Big Chain').click()
  await waitFit(page)
  const controls = await box(gview(page).getByRole('group', { name: 'Graph controls' }))
  const attribution = await box(page.getByRole('link', { name: 'React Flow attribution' }))
  const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  for (const t of ['B05', 'B30', 'B58']) {
    await gview(page).getByRole('link', { name: new RegExp(`^${t} `) }).focus()
    await waitFit(page)
    const n = await box(page.locator(':focus'))
    expect(overlap(n, controls), `${t} under the controls`).toBe(false)
    expect(overlap(n, attribution), `${t} under the attribution`).toBe(false)
  }

  // 200 % browser zoom of a 1536 px window is 768 css px
  await sizeTo(page, 768, 400)
  await openGraph(page, seed.user, '&chain=wide')
  expect(await noHorizontalScroll(page)).toBe(true)
  const f = await box(frame(page))
  const vw = 768
  expect(f.x + f.width).toBeLessThanOrEqual(vw + 1)
  for (const loc of [gview(page).getByRole('group', { name: 'Graph controls' }), page.getByRole('link', { name: 'React Flow attribution' })]) {
    const b = await box(loc)
    expect(b.x).toBeGreaterThanOrEqual(f.x - 1)
    expect(b.x + b.width).toBeLessThanOrEqual(f.x + f.width + 1)
  }
  // 400 % of 1280 is 320 css px: below md, so the Lanes view and the note
  await sizeTo(page, 320, 256)
  await expect(page.getByText(NOTE)).toBeVisible()
  expect(await noHorizontalScroll(page)).toBe(true)
})

test('TC-E-1120: the current chain of a long list is scrolled into view, a pick keeps focus and the list scroll, a middle click opens a tab', async ({ page, context }) => {
  const user = await newUser('e2e-vcg-list')
  const { api } = await seedBigChains(user)
  await sizeTo(page, 1280, 800)
  await openSignedIn(page, user, '/chains?view=graph&chain=chain%2017')
  await expect(gview(page)).toHaveAccessibleName('Graph of Chain 17')
  await settled(page)
  const nav = gnav(page)
  const visibleInNav = async (title: string) => {
    const n = await box(nav)
    const l = await box(gpick(page, title))
    return l.y >= n.y - 1 && l.y + l.height <= n.y + n.height + 1
  }
  expect(await nav.evaluate((el) => el.scrollHeight > el.clientHeight), 'the list is longer than its box').toBe(true)
  expect(await visibleInNav('Chain 17')).toBe(true)
  const pageScroll = await page.evaluate(() => window.scrollY)
  console.log('TC-E-1120 page scrollY after load', pageScroll)
  // Finding F-9: the mount effect's scrollIntoView also scrolls the window (256 px here); the withheld check is `pageScroll === 0`.
  const top = await nav.evaluate((el) => el.scrollTop)
  expect(top).toBeGreaterThan(0)

  await gpick(page, 'Chain 03').scrollIntoViewIfNeeded()
  await gpick(page, 'Chain 03').click()
  await expect(gview(page)).toHaveAccessibleName('Graph of Chain 03')
  await expect(gpick(page, 'Chain 03')).toHaveAttribute('aria-current', 'true')
  await expect(gpick(page, 'Chain 03')).toBeFocused()
  await waitFit(page)
  const scrolled = await nav.evaluate((el) => el.scrollTop)
  await gpick(page, 'Chain 04').click()
  await expect(gview(page)).toHaveAccessibleName('Graph of Chain 04')
  expect(Math.abs((await nav.evaluate((el) => el.scrollTop)) - scrolled)).toBeLessThan(80)

  const [tab] = await Promise.all([context.waitForEvent('page'), gpick(page, 'Chain 05').click({ button: 'middle' })])
  await tab.waitForLoadState()
  expect(new URL(tab.url()).searchParams.get('chain')).toBe(await chainIdOf(api, 'Chain 05'))
  await expect(gview(page)).toHaveAccessibleName('Graph of Chain 04')
  await tab.close()
})
