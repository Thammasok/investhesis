import AxeBuilder, { recordContrast } from './lib/axe.ts'
import { expect, test } from '@playwright/test'
import { balanceOf, CASH_STATES, seedCashA, type CashSeed } from './lib/cash.ts'
import { measureContrast } from './lib/contrast.ts'
import type { Scheme } from './lib/hc.ts'
import { switchInPlace } from './lib/i18n.ts'
import { stateTests } from './lib/state-tests.ts'
import { applyTheme } from './lib/vcg.ts'

test.use({ locale: 'en-US', viewport: { width: 1280, height: 900 } })

const VARIANTS = ['light', 'dark', 'th-light', 'th-dark'] as const

// One seed per worker for all 14 ids: stateTests makes a worker fixture per call, so the seed is shared here (no state writes).
let seeded: Promise<CashSeed> | undefined
const sharedSeed = () => (seeded ??= seedCashA())

// TC-E-3230..3243, one id per state, in the order of CASH_STATES (test-cases.md lists them in the same order).
const TITLES = [
  'the filled Cash tab',
  'the empty Cash tab',
  'the Cash tab when the read fails',
  'the Deposit dialog with an error',
  'the Withdraw dialog with the live problem',
  'the Convert dialog with an error',
  'the Dividend dialog with an error',
  'the delete confirm',
  'the delete refused',
  'the trade dialog with the cash problem',
  'the nested Add cash dialog',
  'the first-buy card with Deposit',
  'the portfolio card with balances',
  'Delete stock refused',
] as const

test.describe('axe on every cash state (variants light, dark, Thai light, Thai dark)', () => {
  CASH_STATES.forEach((state, i) =>
    stateTests({
      id: `TC-E-${3230 + i}`,
      title: `no axe violation on ${TITLES[i]}`,
      states: [state],
      variants: VARIANTS,
      seed: sharedSeed,
      enter: async (page, s, ctx, variant) => {
        await s.run(page, ctx)
        if (String(variant).startsWith('th')) await switchInPlace(page, 'th')
        await applyTheme(page, (String(variant).endsWith('dark') ? 'dark' : 'light') as Scheme)
      },
      check: async (page, s, _ctx, variant) => {
        // color-contrast stays out of axe as in the other walkers (owner decision 2026-12-07); the balance text below is measured and recorded.
        const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).exclude('[aria-label="Account menu"]').exclude('[aria-label="เมนูบัญชี"]')
        const result = await (s.modal ? builder.disableRules(['aria-hidden-focus']) : builder).analyze()
        const serious = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        expect(serious.map((v) => `${s.name} (${variant}): ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
        if (s.name === 'cash-filled') recordContrast(`balance text (${variant})`, (await measureContrast(balanceOf(page, 'THB'))).ratio, 4.5)
      },
    }),
  )
})
