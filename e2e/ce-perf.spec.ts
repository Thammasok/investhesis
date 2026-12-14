import { expect, test, type Request } from '@playwright/test'
import { psql } from './lib/kit.ts'
import { percentile } from './lib/i18n.ts'
import { newUser, apiAs, openSignedIn, settled } from './lib/sl.ts'
import { ZONE } from './lib/ce.ts'
import { bestOf, MAX_WAIT_MS, waitForQuietMachine } from './lib/quiet.ts'

// Measure on a quiet machine: other processes on the performance cores doubled every figure (lib/quiet.ts).
test.beforeAll(async () => {
  test.setTimeout(MAX_WAIT_MS + 60_000)
  await waitForQuietMachine('ce-perf')
})

test.use({ timezoneId: ZONE, locale: 'en-US' })

// A wall-clock measurement: it runs in the `final` project, on one worker, after the others have finished.
test('TC-E-2487: toggling the CEO style filter and Group by 20 times on 1,000 stocks sends no request and takes under 200 ms (p95)', async ({ page }) => {
  test.setTimeout(600_000)
  const user = await newUser('e2e-ce-perf')
  await apiAs(user)
  const styles = "(array['founder_led','professional_manager','turnaround','operator','visionary','financial_engineer','other'])"
  psql(
    `insert into app.stocks (id, user_id, market, exchange, currency, ticker, name)
       select gen_random_uuid(), '${user.id}', 'US', 'NASDAQ', 'USD', 'K' || lpad(g::text, 4, '0'), 'Stock ' || g from generate_series(1, 1000) g;
     insert into app.ceo_years (user_id, stock_id, year, ceo_name, style)
       select '${user.id}', s.id, 2020, 'Boss', ${styles}[1 + (row_number() over (order by s.ticker))::int % 7] from app.stocks s where s.user_id = '${user.id}' and s.ticker < 'K0900';`,
  )
  await openSignedIn(page, user, '/stocks')
  await expect(page.locator('p[role="status"]').first()).toContainText('1,000')
  await settled(page)
  const requests: Request[] = []
  page.on('request', (r) => /\/api\//.test(r.url()) && requests.push(r))

  const measure = async (go: () => Promise<void>, ready: () => Promise<void>) => {
    const t0 = Date.now()
    await go()
    await ready()
    return Date.now() - t0
  }
  const status = page.locator('p[role="status"]').first()
  const lens = page.getByRole('combobox', { name: 'Group by' })
  // Best of 3 rounds (lib/quiet.ts): a further round opens /stocks again; a regroup must send no request in any round.
  const { samples, lensSamples, regroupRequests } = await bestOf(
    'TC-E-2487',
    async (round) => {
      if (round > 1) {
        await page.goto('/stocks')
        await expect(status).toContainText('1,000')
        await settled(page)
      }
      const samples: number[] = []
      for (let i = 0; i < 20; i++) {
        samples.push(await measure(() => page.evaluate(() => { history.pushState({}, '', '/stocks?ceoStyle=turnaround'); dispatchEvent(new PopStateEvent('popstate')) }), () => expect(status).toContainText('of 1,000')))
        await measure(() => page.evaluate(() => { history.pushState({}, '', '/stocks'); dispatchEvent(new PopStateEvent('popstate')) }), () => expect(status).not.toContainText('of 1,000'))
      }
      await page.goto('/concentration?lens=ceoStyle')
      await expect(page.getByRole('button', { name: /^Show stocks in/ }).first()).toBeVisible()
      await settled(page)
      const before = requests.length
      const lensSamples: number[] = []
      for (let i = 0; i < 20; i++) {
        const to = i % 2 === 0 ? 'Market' : 'CEO style'
        const ready = i % 2 === 0 ? page.getByRole('button', { name: 'Show stocks in US', exact: true }) : page.getByRole('button', { name: 'Show stocks in Turnaround', exact: true })
        lensSamples.push(await measure(async () => { await lens.click(); await page.getByRole('option', { name: to, exact: true }).click() }, () => expect(ready).toBeVisible()))
      }
      return { samples, lensSamples, regroupRequests: requests.length - before }
    },
    (f) => percentile(f.samples, 0.95) < 200 && percentile(f.lensSamples, 0.95) < 200,
  )
  console.log(`TC-E-2487 filter p95 ${percentile(samples, 0.95).toFixed(0)} ms (median ${percentile(samples, 0.5).toFixed(0)}), Group by p95 ${percentile(lensSamples, 0.95).toFixed(0)} ms (includes the two clicks)`)
  expect(regroupRequests).toBe(0)
  expect(requests.map((r) => `${r.method()} ${new URL(r.url()).pathname}`).filter((u) => !/\/concentration|\/stocks$|\/lists$|\/settings$|\/portfolios$|\/me$/.test(u))).toEqual([])
  expect(percentile(samples, 0.95)).toBeLessThan(200)
  expect(percentile(lensSamples, 0.95)).toBeLessThan(200)
})
