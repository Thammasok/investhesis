import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type BrowserContext, type Page, type Request } from '@playwright/test'
import { newUser, openSignedIn, settled, WEB_ORIGIN } from './lib/sl.ts'
import { nameBox, chainMenu, editChain, renameDialog, ZONE } from './lib/vc.ts'
import { applyTheme, CHUNK_URL, gpick, gview, openGraph, seedChainsDataset, seedVcgE, viewMode, waitFit } from './lib/vcg.ts'

test.use({ timezoneId: ZONE, actionTimeout: 15_000 })

const chunkRequests = (seen: Request[]) => seen.filter((r) => CHUNK_URL.test(r.url())).map((r) => new URL(r.url()).pathname)

test('TC-E-1115: the canvas chunk is requested only when the Graph is drawn, once, and never on other pages or on a phone', async ({ page, browser }) => {
  test.setTimeout(300_000)
  const seed = await seedChainsDataset()
  const stock = seed.stocks['ASML']!.id
  const seen: Request[] = []
  page.on('request', (r) => seen.push(r))
  await openSignedIn(page, seed.user, '/stocks')
  await settled(page)
  for (const path of ['/chains', '/stocks', '/concentration', '/lists', '/import-export', `/stocks/${stock}`]) {
    await page.goto(path)
    await settled(page)
  }
  expect(chunkRequests(seen), 'the first six visits').toEqual([])
  // the sign-in page, signed out
  const out = await (await browser.newContext({ locale: 'en-US' })).newPage()
  const outSeen: Request[] = []
  out.on('request', (r) => outSeen.push(r))
  await out.goto('/auth/sign-in')
  await settled(out)
  expect(chunkRequests(outSeen)).toEqual([])
  await out.context().close()
  // the phone
  const phone = await (await browser.newContext({ locale: 'en-US', viewport: { width: 360, height: 740 } })).newPage()
  const phoneSeen: Request[] = []
  phone.on('request', (r) => phoneSeen.push(r))
  await openSignedIn(phone, seed.user, '/chains?view=graph')
  await settled(phone)
  await expect(phone.getByText('The graph needs a wider screen. Showing lanes.')).toBeVisible()
  expect(chunkRequests(phoneSeen)).toEqual([])
  await phone.context().close()

  // Graph requests it once
  await page.goto('/chains')
  await settled(page)
  expect(chunkRequests(seen)).toEqual([])
  await viewMode(page, 'Graph').click()
  await expect(gview(page)).toBeVisible()
  await settled(page)
  const first = chunkRequests(seen)
  expect(first.length).toBeGreaterThan(0)
  expect(first.filter((p) => /xyflow/i.test(p)).length).toBeLessThanOrEqual(1)
  const afterGraph = seen.length
  await gpick(page, 'Oil & Gas').click()
  await expect(gview(page)).toHaveAccessibleName('Graph of Oil & Gas')
  await gpick(page, 'AI & Semis').click()
  await viewMode(page, 'Lanes').click()
  // The press is applied through the address; until Lanes is drawn the Graph button still reads pressed and a click on it is ignored.
  await expect(viewMode(page, 'Lanes')).toHaveAttribute('aria-pressed', 'true')
  await viewMode(page, 'Graph').click()
  await expect(viewMode(page, 'Graph')).toHaveAttribute('aria-pressed', 'true')
  await expect(gview(page)).toBeVisible()
  await settled(page)
  const later = seen.slice(afterGraph).filter((r) => CHUNK_URL.test(r.url()))
  expect(later.map((r) => r.url())).toEqual([])
})

/** The whole graph journey: draw, picks, zoom and fit, a focus walk, a rename, the dark theme, a reload. */
async function journey(page: Page, user: { email: string }, api: { stocks: () => Promise<unknown[]> }) {
  await openGraph(page, user)
  await gpick(page, 'Oil & Gas').click()
  await expect(gview(page)).toHaveAccessibleName('Graph of Oil & Gas')
  await gview(page).getByRole('button', { name: 'Zoom in' }).click()
  await gview(page).getByRole('button', { name: 'Fit to view' }).click()
  await waitFit(page)
  await gview(page).getByRole('link', { name: /^PTTEP / }).focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await editChain(page, 'Oil & Gas')
  await nameBox(page).fill('Energy')
  await renameDialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(renameDialog(page)).toHaveCount(0)
  await expect(gview(page)).toHaveAccessibleName('Graph of Energy')
  await applyTheme(page, 'dark')
  await viewMode(page, 'Lanes').click()
  // The press is applied through the address; until Lanes is drawn the Graph button still reads pressed and a click on it is ignored.
  await expect(viewMode(page, 'Lanes')).toHaveAttribute('aria-pressed', 'true')
  await viewMode(page, 'Graph').click()
  await expect(viewMode(page, 'Graph')).toHaveAttribute('aria-pressed', 'true')
  await expect(gview(page)).toBeVisible()
  await page.setViewportSize({ width: 600, height: 800 })
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.reload()
  await expect(gview(page)).toBeVisible()
  await settled(page)
  await api.stocks()
}

test('TC-E-1116: the journey makes no request outside the web server, the API and Supabase, and the attribution is only a link', async ({ page, context }) => {
  test.setTimeout(300_000)
  const seed = await seedChainsDataset()
  const outside: string[] = []
  const failed: string[] = []
  const errors: string[] = []
  await context.route('**/*', (route) => {
    const o = new URL(route.request().url()).origin
    if (o === WEB_ORIGIN || o === 'http://127.0.0.1:54321' || o.startsWith('data:') || o === 'null' || o === 'about:') return route.continue()
    outside.push(route.request().url())
    return route.abort()
  })
  page.on('requestfailed', (r) => failed.push(`${r.url()} ${r.failure()?.errorText}`))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  const requests: Request[] = []
  page.on('request', (r) => requests.push(r))
  await journey(page, seed.user, seed.api)
  expect(outside).toEqual([])
  expect(requests.filter((r) => /reactflow\.dev|xyflow\.com|googleapis|gstatic|cdn\.|analytics|pingback/i.test(r.url()))).toEqual([])
  expect(failed.filter((f) => !/net::ERR_ABORTED/.test(f))).toEqual([])
  expect(errors).toEqual([])
  const link = page.getByRole('link', { name: 'React Flow attribution' })
  await expect(link).toBeVisible()
  expect(await link.getAttribute('href')).toMatch(/^https:\/\/reactflow\.dev(\/|$)/)
  expect(await link.getAttribute('rel')).toMatch(/noopener/)
  // The Supabase session (`sb-*-auth-token`) holds a random JWT that can contain "850" by chance (flake seen once in 8 runs);
  // it is not app data, so it is left out and everything else the page stores is still searched.
  const stored = await page.evaluate(() => {
    const own = (area: Storage) => Object.fromEntries(Object.entries(area).filter(([k]) => !/^sb-.*-auth-token/.test(k)))
    return JSON.stringify([own(localStorage), own(sessionStorage)])
  })
  for (const s of ['AI & Semis', 'Oil & Gas', '850', '36.5']) expect(stored).not.toContain(s)
})

test('TC-E-1127: the journey logs no error and none of React Flow\'s or React\'s warnings', async ({ page }) => {
  test.setTimeout(300_000)
  const seed = await seedChainsDataset()
  await seedVcgE(seed.user)
  const lines: string[] = []
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && lines.push(`${m.type()}: ${m.text()}`))
  page.on('pageerror', (e) => lines.push(`pageerror: ${e.message}`))
  await journey(page, seed.user, seed.api)
  await gpick(page, 'Big Chain').click()
  await expect(gview(page)).toHaveAccessibleName('Graph of Big Chain')
  await waitFit(page)
  // Vite's own and React Router's notice about the first hydration is not from this slice
  const own = lines.filter((l) => !/No `HydrateFallback` element provided/.test(l))
  expect(own.filter((l) => l.startsWith('error') || l.startsWith('pageerror'))).toEqual([])
  expect(own.filter((l) => /nodeTypes|edgeTypes|parent node|container needs|width and a height|unique "key"|act\(|focus-trap|FocusScope|Warning:/i.test(l))).toEqual([])
  expect(own).toEqual([])
})

test('TC-E-1122: a blocked canvas chunk shows a local alert, Try again retries, Show lanes leaves the graph', async ({ page }) => {
  test.setTimeout(240_000)
  const seed = await seedChainsDataset()
  const pageErrors: string[] = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  const attempts: string[] = []
  await page.route(CHUNK_URL, (route) => {
    attempts.push(route.request().url())
    return route.abort()
  })
  await openSignedIn(page, seed.user, '/chains?view=graph')
  const alertText = 'The graph could not load. Check your connection and try again, or use the Lanes view.'
  await expect(page.getByText(alertText)).toBeVisible()
  // the list and header render, the route error page does not
  await expect(page.getByRole('navigation', { name: 'Chains' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'AI & Semis' })).toBeVisible()
  await expect(page.getByText(/Something went wrong/i)).toHaveCount(0)
  expect(await page.getByText(alertText).evaluate((el) => !!el.closest('[class*="min-h-[420px]"]'))).toBe(true)
  const before = attempts.length
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText(alertText)).toBeVisible()
  expect(attempts.length, 'Try again requests the chunk again').toBeGreaterThan(before)
  await page.unroute(CHUNK_URL)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(gview(page)).toBeVisible()
  await expect(page.getByText(alertText)).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 2, name: 'AI & Semis' })).toBeVisible()

  // a reload with the chunk blocked, then Show lanes
  await page.route(CHUNK_URL, (route) => route.abort())
  await page.reload()
  await expect(page.getByText(alertText)).toBeVisible()
  await page.getByRole('button', { name: 'Show lanes' }).click()
  await expect(viewMode(page, 'Lanes')).toHaveAttribute('aria-pressed', 'true')
  expect(new URL(page.url()).search).toBe('')
  await expect(page.getByRole('region', { name: 'AI & Semis', exact: true })).toBeVisible()
  expect(pageErrors).toEqual([])
})

test('TC-E-1130: the page address, the chain name and the search text reach neither a request URL nor the API log', async ({ page }) => {
  test.setTimeout(240_000)
  const user = await newUser('e2e-vcg-priv')
  const seed = await seedChainsDataset(undefined, user)
  const requests: Request[] = []
  let lastRequestId = ''
  page.on('request', (r) => requests.push(r))
  page.on('response', (r) => {
    if (r.url().includes('/api/')) lastRequestId = r.headers()['x-request-id'] ?? lastRequestId
  })
  await openSignedIn(page, seed.user, '/chains?view=graph&chain=ai%20%26%20semis&q=nvda')
  await expect(gview(page)).toHaveAccessibleName('Graph of AI & Semis')
  await settled(page)
  await page.getByRole('searchbox', { name: 'Search stocks' }).fill('')
  await gpick(page, 'AI & Semis').click()
  await editChain(page, 'AI & Semis')
  await nameBox(page).fill('Chips sentinel')
  await renameDialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(renameDialog(page)).toHaveCount(0)
  await settled(page)

  const apiUrls = requests.filter((r) => r.url().includes('/api/')).map((r) => decodeURIComponent(r.url()))
  for (const url of apiUrls) expect(url).not.toMatch(/view=|chain=|semis|sentinel|nvda/i)
  // the real browser sends the page address as Referer on every same-origin call
  expect(requests.some((r) => r.url().includes('/api/') && /view=graph/.test(r.headers()['referer'] ?? ''))).toBe(true)
  const logFile = join(__dirname, '.output/dev-server.log')
  await expect.poll(() => readFileSync(logFile, 'utf8').includes(lastRequestId), { timeout: 10_000 }).toBe(true)
  const log = readFileSync(logFile, 'utf8')
    .split('\n')
    .filter((l) => !l.includes('[vite]'))
    .join('\n')
  for (const s of ['view=graph', 'chain=', 'q=nvda', 'localhost:5173/chains', 'Chips sentinel', 'ai%20%26%20semis', '98765.4321', '36.500000']) expect(log, s).not.toContain(s)
  expect(log).toMatch(/"referer": "\[redacted\]"/)
  void (null as unknown as BrowserContext)
})
