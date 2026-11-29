import { expect, test, type Page } from '@playwright/test'
import { apiAs, newUser, openSignedIn, settled, th, us } from './lib/sl.ts'
import { chainSummary, ZONE } from './lib/vc.ts'
import { box, gnav, gpick, gview, openGraph, seedChainsDataset, seedVcgF, stageFigures, stockValues, VCG_F_NAMES } from './lib/vcg.ts'

test.use({ timezoneId: ZONE, actionTimeout: 15_000 })
const params = (page: Page) => new URL(page.url()).searchParams

test('TC-E-1123: one investor never sees another investor\'s chain, count or name in the graph', async ({ page }) => {
  test.setTimeout(240_000)
  const u = await newUser('e2e-vcg-u')
  const v = await newUser('e2e-vcg-v')
  const ua = await apiAs(u)
  const va = await apiAs(v)
  await ua.stock(us('UB1', { valueChain: 'Banks', valueChainPosition: 'Midstream' }))
  await ua.stock(us('UO1', { valueChain: 'Oil', valueChainPosition: 'Upstream' }))
  for (let i = 1; i <= 5; i++) await va.stock(th(`VB${i}`, { valueChain: 'Banks', valueChainPosition: 'Midstream' }))
  await va.stock(th('VF1', { valueChain: 'Finance', valueChainPosition: 'Upstream' }))
  await va.stock(th('VO1', { valueChain: 'Oil', valueChainPosition: 'Upstream' }))

  await openGraph(page, u)
  await expect(gnav(page).getByRole('link')).toHaveText(['Banks1 stock · none held', 'Oil1 stock · none held'])
  await openSignedIn(page, u, '/chains?view=graph&chain=finance')
  await expect(page.getByText(/The chosen chain is not in this view\. Showing Banks\./)).toBeVisible()
  await expect(page.getByText('Finance')).toHaveCount(0)
  await openSignedIn(page, u, '/chains?view=graph&chain=banks')
  await expect(chainSummary(page.getByRole('region', { name: 'Banks', exact: true }))).toContainText('1 stock')

  await openGraph(page, v, '&chain=banks')
  await expect(chainSummary(page.getByRole('region', { name: 'Banks', exact: true }))).toContainText('5 stocks')
  await expect(gnav(page).getByRole('link')).toHaveCount(3)
  // a rename by V does not change U's graph
  await va.renameChain({ from: 'Banks', to: 'Lenders' })
  await openGraph(page, u)
  await expect(gnav(page).getByRole('link', { name: /^Banks/ })).toContainText('1 stock')
  await expect(page.getByText('Lenders')).toHaveCount(0)
})

test('TC-E-1124: awkward names stay text, survive the address round trip and fit their boxes', async ({ page }) => {
  test.setTimeout(300_000)
  const seed = await seedVcgF()
  const errors: string[] = []
  let dialogs = 0
  page.on('dialog', (d) => {
    dialogs++
    void d.dismiss()
  })
  page.on('pageerror', (e) => errors.push(e.message))
  await openGraph(page, seed.user)
  const links = gnav(page).getByRole('link')
  const count = await links.count()
  expect(count).toBe(Object.keys(VCG_F_NAMES).length)
  expect(await page.locator('main img, section img, main b, section b').count()).toBe(0)
  for (let i = 0; i < count; i++) {
    await links.nth(i).click()
    await expect(links.nth(i)).toHaveAttribute('aria-current', 'true')
    await expect(gview(page)).toBeVisible()
    const address = page.url()
    const title = (await page.getByRole('heading', { level: 2 }).first().textContent())!
    await page.reload()
    await expect(gview(page)).toHaveAccessibleName(`Graph of ${title}`)
    expect(page.url()).toBe(address)
    expect([...params(page).keys()].filter((k) => !['view', 'chain'].includes(k))).toEqual([])
    // no text sticks out of any node or out of the list
    const overflow = await page.evaluate(() => {
      const bad: string[] = []
      for (const node of document.querySelectorAll('.react-flow__node-stock, nav[aria-label="Chains"] a')) {
        const r = node.getBoundingClientRect()
        for (const el of node.querySelectorAll('*')) {
          const c = el.getBoundingClientRect()
          if (c.width > 0 && (c.right > r.right + 1 || c.left < r.left - 1)) bad.push((el.textContent ?? '').slice(0, 20))
        }
      }
      return bad
    })
    expect(overflow, title).toEqual([])
  }
  await openGraph(page, seed.user, `&chain=${encodeURIComponent(VCG_F_NAMES.markup.toLowerCase())}`)
  await expect(gview(page)).toHaveAccessibleName(`Graph of ${VCG_F_NAMES.markup}`)
  await expect(page.getByRole('link', { name: /<b>bold<\/b>/ })).toBeVisible()
  const wide = page.locator('.react-flow__node-stock [title^="The Very Long"]').first()
  await expect(wide).toHaveAttribute('title', 'The Very Long Company Name Public Company Limited (Thailand)')
  const w = await wide.evaluate((el) => el.scrollWidth > el.clientWidth)
  expect(w, 'the long name is truncated, not wrapped out of its box').toBe(true)
  expect(dialogs).toBe(0)
  expect(errors).toEqual([])
  void box
})

test('TC-E-1126: without a rate USD holdings show Held and no value, and the values return once a rate is saved', async ({ page }) => {
  test.setTimeout(240_000)
  const seed = await seedChainsDataset({ rate: null })
  await openGraph(page, seed.user)
  await expect(page.getByText('USD holdings are left out of values until you save a rate.')).toBeVisible()
  const noRate = await stockValues(gview(page))
  expect(Object.values(noRate).every((v) => v === null)).toBe(true)
  await expect(gview(page).getByRole('link', { name: /^ASML Held / })).toBeVisible()
  const figures = await stageFigures(gview(page))
  expect(figures.Upstream).not.toContain('฿')
  await expect(page.getByText(/left out of the value/)).toBeVisible()

  await page.getByRole('link', { name: 'Set rate on Concentration' }).click()
  await expect(page).toHaveURL(/\/concentration/)
  await seed.api.saveSettings({ usdThbRate: '36.500000' })
  await page.goBack()
  await expect(gview(page)).toBeVisible()
  await expect(page.getByText('USD holdings are left out of values until you save a rate.')).toHaveCount(0)
  await expect(gview(page).getByRole('link', { name: /^ASML Held .*฿62,050\.00/ })).toBeVisible()
  expect((await stageFigures(gview(page))).Upstream).toBe('2 stocks · 1 held · ฿62,050.00 · 35.4%')
  await settled(page)
  void gpick
})
