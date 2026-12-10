import AxeBuilder from './lib/axe.ts'
import { expect, test } from '@playwright/test'
import type { Scheme } from './lib/hc.ts'
import { switchInPlace } from './lib/i18n.ts'
import { PT_STATES, seedPwA } from './lib/pt.ts'
import { stateTests } from './lib/state-tests.ts'
import { applyTheme } from './lib/vcg.ts'

test.use({ locale: 'en-US' })

const VARIANTS = ['light', 'dark', 'th-light', 'th-dark'] as const

test.describe('axe on every state of the portfolio detail tabs', () => {
  stateTests({
    id: 'TC-E-2303',
    title: 'no axe violation on a tabs state',
    states: PT_STATES,
    variants: VARIANTS,
    seed: () => seedPwA(),
    enter: async (page, state, ctx, variant) => {
      await state.run(page, ctx)
      if (String(variant).startsWith('th')) await switchInPlace(page, 'th')
      await applyTheme(page, (String(variant).endsWith('dark') ? 'dark' : 'light') as Scheme)
    },
    check: async (page, state) => {
      // color-contrast stays out as in the other walkers (owner decision 2026-12-07); TC-E-2207 of v1.2 measures the slice colours.
      const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('[aria-label="Account menu"]').exclude('[aria-label="เมนูบัญชี"]')
      const result = await (state.modal ? builder.disableRules(['aria-hidden-focus']) : builder).analyze()
      const serious = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
      expect(serious.map((v) => `${state.name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
    },
  })
})
