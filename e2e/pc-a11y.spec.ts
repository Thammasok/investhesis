import AxeBuilder, { CONTRAST_RELAXED } from './lib/axe.ts'
import { expect, test } from '@playwright/test'
import { measureContrast } from './lib/contrast.ts'
import type { Scheme } from './lib/hc.ts'
import { switchInPlace } from './lib/i18n.ts'
import { editDialog, openEdit, openPc, PC_STATES, seedPcA, type PcSeed } from './lib/pc.ts'
import { stateTests } from './lib/state-tests.ts'
import { applyTheme } from './lib/vcg.ts'

test.use({ locale: 'en-US' })

const VARIANTS = ['light', 'dark', 'th-light', 'th-dark'] as const

test.describe('axe on every state of the portfolio currency slice', () => {
  stateTests({
    id: 'TC-E-2018',
    title: 'no axe violation on a portfolio currency state',
    states: PC_STATES,
    variants: VARIANTS,
    seed: () => seedPcA(),
    enter: async (page, state, ctx, variant) => {
      await state.run(page, ctx)
      if (String(variant).startsWith('th')) await switchInPlace(page, 'th')
      await applyTheme(page, (String(variant).endsWith('dark') ? 'dark' : 'light') as Scheme)
    },
    check: async (page, state) => {
      const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('[aria-label="Account menu"]').exclude('[aria-label="เมนูบัญชี"]')
      const result = await (state.modal ? builder.disableRules(['aria-hidden-focus']) : builder).analyze()
      const serious = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
      expect(serious.map((v) => `${state.name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
    },
  })
})

test.describe('measured contrast of the portfolio currency slice', () => {
  test.beforeEach(() => test.skip(true, CONTRAST_RELAXED))
  for (const scheme of ['light', 'dark'] as const) {
    test(`TC-E-2019: the not-set text, the locked hint and the Set currency button reach 4.5:1 in ${scheme} mode`, async ({ page }) => {
      const seed: PcSeed = await seedPcA()
      await openPc(page, seed.user)
      await applyTheme(page, scheme)
      const fails: string[] = []
      const check = async (label: string, target: ReturnType<typeof page.locator>) => {
        const m = await measureContrast(target.first())
        if (m.ratio < 4.5) fails.push(`${label}: ${m.ratio}:1`)
      }
      await check('not set', page.getByText('Currency not set'))
      await check('set button', page.getByRole('button', { name: /^Set currency/ }))
      await openEdit(page, 'Dime USD')
      await check('locked hint', editDialog(page).getByText('Locked because this portfolio has trades.'))
      expect(fails).toEqual([])
    })
  }
})
