import { expect, test } from '@playwright/test'
import { openOverview, OV_SENTINEL, section, seedOvA, seedPortfolios, totalOf } from './lib/ov.ts'
import { WEB_ORIGIN } from './lib/kit.ts'
import { API_ORIGIN, apiAs, newUser, openSignedIn, settled, STORAGE_KEY, th, type SavedPortfolio } from './lib/sl.ts'
import { must } from './lib/ss.ts'

test.use({ locale: 'en-US' })

test.describe('the overview belongs to its investor', () => {
  test('TC-E-3181: each investor sees only their own figures, and every request goes to the app\'s own origin with nothing but sign-in in a body', async ({ browser }) => {
    test.setTimeout(120_000)
    const a = await seedOvA()
    const { user: bUser } = await seedPortfolios(['Solo'], [500])

    const sees = async (user: typeof a.user) => {
      const context = await browser.newContext({ locale: 'en-US' })
      const page = await context.newPage()
      const origins = new Set<string>()
      const bodies: string[] = []
      page.on('request', (r) => {
        const url = new URL(r.url())
        if (/^https?:$/.test(url.protocol)) origins.add(url.origin)
        if (r.method() !== 'GET' && r.postData() && !/\/auth\/v1\//.test(url.pathname) && !/\/auth\//.test(url.pathname)) bodies.push(`${r.method()} ${url.pathname}`)
      })
      await openOverview(page, user)
      const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
      await context.close()
      return { origins, bodies, text }
    }

    const b = await sees(bUser)
    expect(b.text).toContain('฿500.00')
    expect(b.text).toContain('1 portfolio')
    for (const own of ['ADBE', 'KO', 'Dime', 'Main', '฿333,150.00', '7,990.00']) expect(b.text, `B does not see ${own}`).not.toContain(own)
    const mine = await sees(a.user)
    expect(mine.text).toContain('฿333,150.00')
    expect(mine.text).not.toContain('Solo')
    for (const r of [b, mine]) {
      expect([...r.origins].filter((o) => o !== WEB_ORIGIN && o !== API_ORIGIN && !o.startsWith('http://127.0.0.1') && !o.startsWith('http://localhost')), 'only the app\'s own origin').toEqual([])
      expect(r.bodies, 'no request body leaves the page but a sign-in').toEqual([])
    }
  })

  test('TC-E-3195: a distinctive portfolio name, deposit, shares and price are seeded and shown; the final whole-log scan (zz-api-logs) then finds none of them in the API output', async ({ page }) => {
    test.setTimeout(120_000)
    const user = await newUser('e2e-ov-privacy')
    const api = await apiAs(user)
    const p = (await must(api.addPortfolio({ name: OV_SENTINEL.name, currency: 'THB' }))) as SavedPortfolio
    const stock = await api.stock(th('SNTL', { name: 'Sentinel Holdings' }))
    await must(api.fund(p.id, 'THB', OV_SENTINEL.deposit))
    await must(api.call('POST', `/stocks/${stock.id}/transactions`, { type: 'buy', portfolioId: p.id, date: '2026-11-02', shares: OV_SENTINEL.shares, price: OV_SENTINEL.price }))
    await openOverview(page, user)
    await expect(section(page).getByRole('link', { name: OV_SENTINEL.name }).first()).toBeVisible()
    await expect(totalOf(page)).toHaveText('฿7,654,321.12')
    // Nothing of it is written to the browser's storage but the session.
    const stored = await page.evaluate((key) => JSON.stringify(Object.entries({ ...localStorage }).filter(([k]) => k !== key)), STORAGE_KEY)
    for (const secret of [OV_SENTINEL.name, OV_SENTINEL.deposit, OV_SENTINEL.shares, OV_SENTINEL.price]) expect(stored, secret).not.toContain(secret)
    await openSignedIn(page, user, '/portfolios')
    await settled(page)
  })
})
