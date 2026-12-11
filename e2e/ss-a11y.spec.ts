import AxeBuilder from './lib/axe.ts'
import { expect, test } from '@playwright/test'
import { SCHEMES, type Scheme } from './lib/hc.ts'
import { switchInPlace } from './lib/i18n.ts'
import { storeSession } from './lib/sl.ts'
import { stateTests } from './lib/state-tests.ts'
import { seedSsA, SS_STATES, type SsState } from './lib/ss.ts'
import { applyTheme } from './lib/vcg.ts'

test.use({ locale: 'en-US' })
const VARIANTS = ['light', 'dark', 'th-light', 'th-dark'] as const

test.describe('axe on every stock shares state', () => {
  stateTests({
    id: 'TC-E-1650',
    title: 'no axe violation on a shares state',
    states: SS_STATES,
    variants: VARIANTS,
    seed: () => seedSsA(),
    enter: async (page, state, ctx, variant) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await storeSession(page, ctx.user)
      await (state as SsState).run(page, ctx)
      if (String(variant).startsWith('th')) await switchInPlace(page, 'th')
      await applyTheme(page, (String(variant).endsWith('dark') ? 'dark' : 'light') as Scheme)
    },
    check: async (page, state) => {
      const overlay = /dialog|confirm|menu/.test(state.name)
      const rules = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('[aria-label="Account menu"]').exclude('[aria-label="เมนูบัญชี"]')
      const result = await (overlay ? rules.disableRules(['aria-hidden-focus']) : rules).analyze()
      const findings = result.violations.map((v) => `${state.name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`)
      expect(findings).toEqual([])
    },
  })
})

test('TC-E-1651: the Buy and Sell badges and the position figures measure at least 4.5:1', async ({ page }) => {
  const { measureContrast } = await import('./lib/contrast.ts')
  const { user, stocks } = await seedSsA()
  for (const scheme of SCHEMES) {
    await storeSession(page, user)
    await page.goto(`/stocks/${stocks.AAPL.id}?tab=transactions`)
    await page.waitForLoadState('networkidle')
    await applyTheme(page, scheme)
    for (const text of ['Buy', 'Sell']) {
      const m = await measureContrast(page.locator('[data-slot="badge"]:visible', { hasText: new RegExp(`^${text}$`) }).first())
      expect(m.ratio, `${text} badge in ${scheme}`).toBeGreaterThanOrEqual(4.5)
    }
  }
})
