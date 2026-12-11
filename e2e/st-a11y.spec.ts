import AxeBuilder from './lib/axe.ts'
import { expect, test } from '@playwright/test'
import type { Scheme } from './lib/hc.ts'
import { switchInPlace } from './lib/i18n.ts'
import { seedStA, ST_STATES } from './lib/st.ts'
import { stateTests } from './lib/state-tests.ts'
import { applyTheme } from './lib/vcg.ts'

test.use({ locale: 'en-US' })

// One walker per variant so each keeps its own id: TC-E-2735 light, 2736 dark, 2737 Thai light, 2738 Thai dark.
const VARIANTS = [
  ['TC-E-2735', 'light'],
  ['TC-E-2736', 'dark'],
  ['TC-E-2737', 'th-light'],
  ['TC-E-2738', 'th-dark'],
] as const

test.describe('axe on every state of the stock detail tabs', () => {
  for (const [id, variant] of VARIANTS) {
    stateTests({
      id,
      title: 'no axe violation on a stock tabs state',
      states: ST_STATES,
      variants: [variant],
      seed: () => seedStA(),
      enter: async (page, state, ctx) => {
        await state.run(page, ctx)
        if (variant.startsWith('th')) await switchInPlace(page, 'th')
        await applyTheme(page, (variant.endsWith('dark') ? 'dark' : 'light') as Scheme)
      },
      check: async (page, state) => {
        // color-contrast stays out as in the other walkers (owner decision 2026-12-07).
        const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('[aria-label="Account menu"]').exclude('[aria-label="เมนูบัญชี"]')
        const result = await (state.modal ? builder.disableRules(['aria-hidden-focus']) : builder).analyze()
        const serious = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        expect(serious.map((v) => `${state.name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
      },
    })
  }
})
