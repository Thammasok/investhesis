import AxeBuilder from './lib/axe.ts'
import { expect, test } from '@playwright/test'
import { FIN_STATES, seedFinStates } from './lib/fin.ts'
import type { Scheme } from './lib/hc.ts'
import { switchInPlace } from './lib/i18n.ts'
import { stateTests } from './lib/state-tests.ts'
import { applyTheme } from './lib/vcg.ts'

test.use({ locale: 'en-US' })

// TC-E-2675: every state in light, dark, Thai light and Thai dark (one test per state and variant).
// F-FIN-12: the tree rows carry aria-level on a <tr> of a plain table, which axe rejects (aria-conditional-attr); the three table states are pinned.
const TABLE_STATES = ['income-annual', 'expanded-all', 'balance-quarterly']
const walker = (id: string, states: typeof FIN_STATES, expectFail: boolean) =>
  stateTests({
    id,
    title: 'no axe violation on a Financials state',
    states,
    variants: ['light', 'dark', 'th-light', 'th-dark'],
    seed: () => seedFinStates(),
    enter: async (page, state, ctx, variant) => {
      await state.run(page, ctx)
      if (variant?.startsWith('th')) await switchInPlace(page, 'th')
      await applyTheme(page, (variant?.endsWith('dark') ? 'dark' : 'light') as Scheme)
    },
    check: async (page, state) => {
      // color-contrast stays out as in the other walkers (owner decision 2026-12-07).
      const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('[aria-label="Account menu"]').exclude('[aria-label="เมนูบัญชี"]')
      const result = await (state.modal ? builder.disableRules(['aria-hidden-focus']) : builder).analyze()
      const serious = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
      expect(serious.map((v) => `${state.name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
    },
    ...(expectFail && { fails: () => true }),
  })

test.describe('axe on every state of the Financials tab', () => {
  walker('TC-E-2675', FIN_STATES.filter((s) => !TABLE_STATES.includes(s.name)), false)
  walker('TC-E-2675 [F-FIN-12]', FIN_STATES.filter((s) => TABLE_STATES.includes(s.name)), true)
})
