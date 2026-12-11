import AxeBuilder from './lib/axe.ts'
import { expect, test, type Page } from '@playwright/test'
import type { Scheme } from './lib/hc.ts'
import { switchInPlace } from './lib/i18n.ts'
import { legendOf, openPw, ringCard, seedPwA, type PwSeed, type PwState } from './lib/pw.ts'
import { stateTests } from './lib/state-tests.ts'
import { applyTheme } from './lib/vcg.ts'

// Portfolios v1.4 (docs/features/portfolios/v1.4/dev-plan.md): the ring left of the stock list once the card content is
// 36rem wide (a container query, owner decision 2026-12-11), stacked below that, the left-out note below both.
test.use({ locale: 'en-US' })

const figureOf = (page: Page) => ringCard(page).getByRole('figure')
const listOf = (page: Page) => legendOf(page)
const box = async (page: Page, which: 'figure' | 'list') => (await (which === 'figure' ? figureOf(page) : listOf(page)).boundingBox())!

async function openWeights(page: Page, seed: PwSeed) {
  await openPw(page, seed.user, `/portfolios/${seed.portfolios.Dime.id}?tab=weights`)
  await expect(figureOf(page).locator('svg.recharts-surface')).toBeVisible()
}

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

const sidebar = (page: Page) => page.locator('[data-slot="sidebar"][data-state]').first()

for (const [width, collapsed] of [[768, true], [1024, false], [1280, false], [1440, false]] as const) {
  test(`TC-E-2500: the ring is left of the list at ${width} px${collapsed ? ' with the sidebar closed' : ''}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await openWeights(page, await seedPwA())
    if (collapsed) {
      await page.getByRole('button', { name: 'Toggle Sidebar' }).first().click()
      await expect(sidebar(page)).toHaveAttribute('data-state', 'collapsed')
    } else await expect(sidebar(page)).toHaveAttribute('data-state', 'expanded')
    await expect.poll(async () => (await box(page, 'list')).x > (await box(page, 'figure')).x).toBe(true)
    const figure = await box(page, 'figure')
    const list = await box(page, 'list')
    expect(figure.x + figure.width, 'the ring ends before the list starts').toBeLessThanOrEqual(list.x)
    expect(Math.abs(figure.y - list.y), 'the ring and the list start on the same line').toBeLessThanOrEqual(4)
    expect(list.width, 'the list keeps room for its rows').toBeGreaterThan(200)
    expect(await overflow(page), 'the page scrolls sideways').toBeLessThanOrEqual(0)
  })
}

for (const width of [360, 768]) {
  test(`TC-E-2501: the ring is above the list when the card is narrow, at ${width} px${width === 768 ? ' with the sidebar open' : ''}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await openWeights(page, await seedPwA())
    if (width === 768) await expect(sidebar(page)).toHaveAttribute('data-state', 'expanded')
    const figure = await box(page, 'figure')
    const list = await box(page, 'list')
    expect(figure.y + figure.height, 'the ring ends above the list').toBeLessThanOrEqual(list.y)
    expect(await overflow(page), 'the page scrolls sideways').toBeLessThanOrEqual(0)
    // No weight wraps onto a second line (a narrow list once broke "28.3 %" in two).
    const heights = await listOf(page).locator('.tabular-nums').evaluateAll((els) => els.map((e) => e.getClientRects().length))
    expect(heights.every((n) => n === 1)).toBe(true)
  })
}

test('TC-E-2502: the left-out note spans the card below the ring and the list', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  // No USD/THB rate, so Dime's USD holdings are left out of the ring and named in the note.
  const seed = await seedPwA({ rate: false })
  await openWeights(page, seed)
  const note = ringCard(page).getByRole('note')
  await expect(note).toBeVisible()
  const n = (await note.boundingBox())!
  const figure = await box(page, 'figure')
  const list = await box(page, 'list')
  expect(n.y, 'the note starts below the ring and the list').toBeGreaterThanOrEqual(Math.max(figure.y + figure.height, list.y + list.height) - 1)
  const content = (await ringCard(page).locator('[data-slot="card-content"]').boundingBox())!
  const padding = await ringCard(page).locator('[data-slot="card-content"]').evaluate((el) => {
    const s = getComputedStyle(el)
    return parseFloat(s.paddingLeft) + parseFloat(s.paddingRight)
  })
  expect(n.width, 'the note spans the card content').toBeGreaterThanOrEqual(0.9 * (content.width - padding))
})

test('TC-E-2503: from the Weights tab, Tab reaches the legend links in list order and never stops on the chart', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await openWeights(page, await seedPwA())
  const tab = page.getByRole('tab', { name: 'Weights' })
  await tab.focus()
  const expected = await listOf(page).getByRole('link').evaluateAll((links) => links.map((a) => a.getAttribute('href')))
  expect(expected.length).toBeGreaterThan(0)
  const seen: string[] = []
  for (let i = 0; i < 30 && seen.length < expected.length; i++) {
    await page.keyboard.press('Tab')
    const at = await page.evaluate(() => {
      const el = document.activeElement
      if (el?.closest('svg')) return 'svg'
      return el instanceof HTMLAnchorElement ? el.getAttribute('href') : null
    })
    expect(at, 'a tab stop on the chart').not.toBe('svg')
    if (at !== null && expected.includes(at)) seen.push(at)
  }
  expect(seen).toEqual(expected)
})

const VARIANTS = ['light', 'dark', 'th-light', 'th-dark'] as const
const at = (p: Page, c: PwSeed) => openWeights(p, c)
const PWL_STATES: PwState[] = [
  { name: 'weights-row', run: at },
  { name: 'weights-row-other-open', run: async (p, c) => { await at(p, c); await ringCard(p).getByRole('button', { name: /^Other/ }).click() } },
]

test.describe('axe on the weights row', () => {
  test.use({ viewport: { width: 1280, height: 900 } })
  stateTests({
    id: 'TC-E-2504',
    title: 'no axe violation on the weights row',
    states: PWL_STATES,
    variants: VARIANTS,
    seed: () => seedPwA(),
    enter: async (page, state, ctx, variant) => {
      await state.run(page, ctx)
      if (String(variant).startsWith('th')) await switchInPlace(page, 'th')
      await applyTheme(page, (String(variant).endsWith('dark') ? 'dark' : 'light') as Scheme)
    },
    check: async (page, state) => {
      // color-contrast stays out as in the other walkers (owner decision 2026-12-07, e2e/lib/axe.ts).
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('[aria-label="Account menu"]').exclude('[aria-label="เมนูบัญชี"]').analyze()
      expect(result.violations.map((v) => `${state.name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
    },
  })
})
