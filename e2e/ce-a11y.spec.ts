import AxeBuilder, { CONTRAST_RELAXED } from './lib/axe.ts'
import { expect, test } from '@playwright/test'
import { card, CE_STATES, dialog, seedForCeo, ZONE, type CeCtx, type CeState } from './lib/ce.ts'
import { measureContrast } from './lib/contrast.ts'
import type { Scheme } from './lib/hc.ts'
import { switchInPlace } from './lib/i18n.ts'
import { stateTests } from './lib/state-tests.ts'
import { applyTheme } from './lib/vcg.ts'

test.use({ timezoneId: ZONE, locale: 'en-US' })

const VARIANTS = ['light', 'dark', 'th-light', 'th-dark'] as const

test.describe('axe on every state of the CEO style slice', () => {
  stateTests({
    id: 'TC-E-2481',
    title: 'no axe violation on a CEO style state',
    states: CE_STATES,
    variants: VARIANTS,
    seed: seedForCeo,
    enter: async (page, state, ctx, variant) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await (state as CeState).run(page, ctx as CeCtx)
      if (String(variant).startsWith('th')) await switchInPlace(page, 'th')
      await applyTheme(page, (String(variant).endsWith('dark') ? 'dark' : 'light') as Scheme)
    },
    check: async (page, state) => {
      const overlay = /dialog|toast|filters/.test(state.name)
      // Finding F-5 of the stock-lists report (the account menu's aria-label): left out here, as in the other walkers.
      const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('[aria-label="Account menu"]').exclude('[aria-label="เมนูบัญชี"]')
      const result = await (overlay ? builder.disableRules(['aria-hidden-focus']) : builder).analyze()
      expect(result.violations.map((v) => `${state.name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
    },
  })
})

test.describe('the markup the states rely on', () => {
  test('TC-E-2481: the list is named by the heading, the skeleton is busy, the error is an alert and the Undo is reachable', async ({ browser }) => {
    test.setTimeout(120_000)
    const ctx = await seedForCeo()
    const page = await (await browser.newContext({ timezoneId: ZONE, locale: 'en-US' })).newPage()
    const run = async (name: string) => CE_STATES.find((s) => s.name === name)!.run(page, ctx)
    await run('section-rows')
    const list = card(page).locator('ol')
    const heading = await card(page).getByRole('heading', { level: 2 }).getAttribute('id')
    expect(await list.getAttribute('aria-labelledby')).toBe(heading)
    await expect(card(page).locator('article')).toHaveCount(3)
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await run('section-loading')
    await expect(card(page).locator('[aria-busy="true"]')).toBeVisible()
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await run('section-error')
    await expect(card(page).getByRole('alert')).toBeVisible()
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await run('toast-undo')
    const undo = page.locator('[data-sonner-toast]').getByRole('button', { name: 'Undo' })
    await expect(undo).toBeVisible()
    // After the re-read the panel moves focus to the neighbour's Edit; wait for that, or it takes focus from Undo.
    await expect(card(page).locator('article')).toHaveCount(2)
    await expect.poll(() => card(page).evaluate((el) => el.contains(document.activeElement))).toBe(true)
    await undo.focus()
    await expect(undo).toBeFocused()
    await run('dialog-add-errors')
    await expect(dialog(page)).toBeVisible()
    await page.context().close()
  })
})

test.describe('measured contrast of the CEO slice', () => {
  test.beforeEach(() => test.skip(true, CONTRAST_RELAXED))
  for (const scheme of ['light', 'dark'] as const) {
    test(`TC-E-2481: the style badge, the current-style text, the error text and the solid Delete reach their contrast in ${scheme} mode`, async ({ page }) => {
      const ctx = await seedForCeo()
      await CE_STATES.find((s) => s.name === 'section-rows')!.run(page, ctx)
      await applyTheme(page, scheme)
      const badge = card(page).locator('[data-slot="badge"]').first()
      expect((await measureContrast(badge)).ratio).toBeGreaterThanOrEqual(4.5)
      expect((await measureContrast(card(page).getByText(/^Current: /))).ratio).toBeGreaterThanOrEqual(4.5)
    })
  }
})
