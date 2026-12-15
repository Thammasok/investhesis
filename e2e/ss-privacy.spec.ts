import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { newUser, apiAs, storeSession, toast, us, WEB_ORIGIN } from './lib/sl.ts'
import { addTrade, openStock } from './lib/ss.ts'

const SHARES = '7351.2468'
const PRICE = '9182.7364'
const FEE = '40213.5577'
const NOTE = 'SENTINEL-NOTE-1641'

test('TC-E-1641: no amount or note reaches a URL, a title, storage or the API log; only our origin is called', async ({ page, context }) => {
  const user = await newUser('e2e-ss-priv')
  const api = await apiAs(user)
  const stock = await api.stock(us('PRIV', { name: 'Privacy Inc' }))
  // A buy needs cash since Portfolio Cash: a funded portfolio to buy into.
  await api.fund((await api.addPortfolio({ name: 'Main', currency: 'USD' })).body.id, 'USD', '99999999999999')
  const requests: string[] = []
  const bodies: string[] = []
  context.on('request', (r) => {
    requests.push(r.url())
    if (r.method() !== 'GET') bodies.push(r.postData() ?? '')
  })
  let lastRequestId = ''
  page.on('response', (r) => {
    if (r.url().includes('/api/')) lastRequestId = r.headers()['x-request-id'] ?? lastRequestId
  })
  await openStock(page, user, stock.id)
  await addTrade(page, { date: '2026-06-01', portfolio: 'Main', shares: SHARES, price: PRICE, fee: FEE, note: NOTE })
  await expect(toast(page, 'Buy added')).toBeVisible()
  const title = await page.title()
  const storage = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))
  expect(new Set(requests.map((u) => new URL(u).origin))).toEqual(new Set([WEB_ORIGIN]))
  for (const secret of [SHARES, PRICE, FEE, NOTE]) {
    for (const u of requests) expect(u).not.toContain(secret)
    expect(title).not.toContain(secret)
    expect(storage).not.toContain(secret)
  }
  expect(bodies.some((b) => b.includes(SHARES))).toBe(true)
  const logFile = join(__dirname, '.output/dev-server.log')
  await expect.poll(() => readFileSync(logFile, 'utf8').includes(lastRequestId), { timeout: 10_000 }).toBe(true)
  const log = readFileSync(logFile, 'utf8')
  for (const secret of [SHARES, PRICE, FEE, NOTE]) expect(log, secret).not.toContain(secret)
})

test('TC-E-1642: another investor sees neither the trades nor the stock, and cannot write to it', async ({ page }) => {
  const owner = await newUser('e2e-ss-priv-a')
  const other = await newUser('e2e-ss-priv-b')
  const apiA = await apiAs(owner)
  const apiB = await apiAs(other)
  const stock = await apiA.stock(us('OWN', { name: 'Owned' }))
  await apiA.addTransaction(stock.id, { type: 'buy', date: '2026-01-10', shares: SHARES, price: PRICE })
  expect((await apiB.addTransaction(stock.id, { type: 'buy', date: '2026-01-10', shares: '1', price: '1', currency: 'USD' })).status).toBe(404)
  expect((await apiB.call('GET', `/stocks/${stock.id}/transactions`)).status).toBe(404)
  await storeSession(page, other)
  await page.goto('/stocks')
  await page.waitForLoadState('networkidle')
  expect(await page.content()).not.toContain('OWN')
  expect((await apiA.transactions(stock.id)).transactions).toHaveLength(1)
})
