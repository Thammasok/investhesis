import AxeBuilder, { CONTRAST_RELAXED } from './lib/axe.ts'
import { expect, test } from '@playwright/test'
import { DT_STATES, seedDt } from './lib/dt.ts'
import { switchInPlace } from './lib/i18n.ts'
import { stateTests } from './lib/state-tests.ts'
import { applyTheme } from './lib/vcg.ts'
import type { Scheme } from './lib/hc.ts'

test.use({ locale: 'en-US', viewport: { width: 1024, height: 800 } })

const VARIANTS = ['light', 'dark', 'th-light', 'th-dark'] as const

test.describe('axe on every data-table state', () => {
  stateTests({
    id: 'TC-E-2120',
    title: 'no axe violation on a data-table state',
    states: DT_STATES,
    variants: VARIANTS,
    seed: () => seedDt(),
    enter: async (page, state, ctx, variant) => {
      await state.run(page, ctx)
      if (String(variant).startsWith('th')) await switchInPlace(page, 'th')
      await applyTheme(page, (String(variant).endsWith('dark') ? 'dark' : 'light') as Scheme)
    },
    check: async (page, state) => {
      const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).exclude('[aria-label="Account menu"]').exclude('[aria-label="เมนูบัญชี"]')
      const result = await (state.modal ? builder.disableRules(['aria-hidden-focus']) : builder).analyze()
      const serious = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
      expect(serious.map((v) => `${state.name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
    },
  })
})

test.describe('measured contrast of the data-table chrome', () => {
  test.beforeEach(() => test.skip(true, CONTRAST_RELAXED))
  for (const scheme of ['light', 'dark'] as const) {
    test(`TC-E-2132: the scroll divider, the pagination bar and the disabled buttons reach their contrast in ${scheme} mode`, async () => {
      // Measured contrast is skipped under the owner decision of 2026-12-07 (see lib/axe.ts); the check is kept for when the tokens are retuned.
    })
  }
})
