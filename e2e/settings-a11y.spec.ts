import AxeBuilder from './lib/axe.ts'
import { expect, test } from '@playwright/test'
import type { Scheme } from './lib/hc.ts'
import { switchInPlace } from './lib/i18n.ts'
import { SETTINGS_STATES, seedSettings, settingsNav } from './lib/settings.ts'
import { pageOverflow } from './lib/st.ts'
import { stateTests } from './lib/state-tests.ts'
import { applyTheme } from './lib/vcg.ts'

test.use({ locale: 'en-US' })

test.describe('axe on every page of the Settings area', () => {
  test.use({ viewport: { width: 1280, height: 900 } })
  stateTests({
    id: 'TC-E-3501',
    title: 'no axe violation on a Settings page with its left menu (variants light, dark, Thai light, Thai dark)',
    states: SETTINGS_STATES,
    variants: ['light', 'dark', 'th-light', 'th-dark'] as const,
    seed: () => seedSettings(),
    enter: async (page, state, ctx, variant) => {
      await state.run(page, ctx)
      if (String(variant).startsWith('th')) await switchInPlace(page, 'th')
      await applyTheme(page, (String(variant).endsWith('dark') ? 'dark' : 'light') as Scheme)
    },
    check: async (page, state) => {
      // color-contrast stays out as in the other walkers (owner decision 2026-12-07); the account menu's F-5 likewise.
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).exclude('[aria-label="Account menu"]').exclude('[aria-label="เมนูบัญชี"]').analyze()
      const serious = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
      expect(serious.map((v) => `${state.name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
      await expect(settingsNav(page).locator('[aria-current="page"]')).toHaveCount(1)
    },
  })
})

test.describe('the Settings area at 360 px', () => {
  stateTests({
    id: 'TC-E-3502',
    title: 'at 360 x 800 the page does not overflow and the menu is a row above the page (variants light, Thai light)',
    states: SETTINGS_STATES,
    variants: ['light', 'th-light'] as const,
    seed: () => seedSettings(),
    enter: async (page, state, ctx, variant) => {
      await page.setViewportSize({ width: 360, height: 800 })
      await state.run(page, ctx)
      if (variant === 'th-light') await switchInPlace(page, 'th')
      await applyTheme(page, 'light' as Scheme)
    },
    check: async (page, state) => {
      expect(await pageOverflow(page), `${state.name} overflow`).toBeLessThanOrEqual(0)
      const nav = (await settingsNav(page).boundingBox())!
      const h1 = (await page.getByRole('heading', { level: 1 }).boundingBox())!
      expect(nav.y + nav.height, `${state.name}: the menu sits above the heading`).toBeLessThanOrEqual(h1.y)
    },
  })
})
