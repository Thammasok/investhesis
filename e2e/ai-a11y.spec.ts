import AxeBuilder from './lib/axe.ts'
import { expect, test } from '@playwright/test'
import { AI_STATES, btn, cardOf, openAi, seedAiA } from './lib/ai.ts'
import { measureContrast } from './lib/contrast.ts'
import type { Scheme } from './lib/hc.ts'
import { switchInPlace } from './lib/i18n.ts'
import { stateTests } from './lib/state-tests.ts'
import { applyTheme } from './lib/vcg.ts'

test.use({ locale: 'en-US', viewport: { width: 1280, height: 900 } })

const VARIANTS = ['light', 'dark', 'th-light', 'th-dark'] as const

test.describe('axe on every state of the AI providers page', () => {
  stateTests({
    id: 'TC-E-2934',
    title: 'no axe violation on an AI providers state (variants light, dark, Thai light, Thai dark)',
    states: AI_STATES,
    variants: VARIANTS,
    seed: () => seedAiA(),
    enter: async (page, state, ctx, variant) => {
      await state.run(page, ctx)
      if (String(variant).startsWith('th')) await switchInPlace(page, 'th')
      await applyTheme(page, (String(variant).endsWith('dark') ? 'dark' : 'light') as Scheme)
    },
    check: async (page, state) => {
      // color-contrast stays out as in the other walkers (owner decision 2026-12-07); TC-E-2935 measures the icons.
      const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).exclude('[aria-label="Account menu"]').exclude('[aria-label="เมนูบัญชี"]')
      const result = await (state.modal ? builder.disableRules(['aria-hidden-focus']) : builder).analyze()
      const serious = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
      expect(serious.map((v) => `${state.name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
    },
  })
})

test.describe('measured contrast of the status icons', () => {
  test('TC-E-2935: the connected, refused and muted icons reach 3:1 against the card, and the status text reaches AA', async ({ page }) => {
    test.setTimeout(120_000)
    const { user, api } = await seedAiA()
    await api.saveAiConnection('gemini', { apiKey: 'AIza-test-0000000000-limit', model: 'gemini-3.8-flash' })
    const found: string[] = []
    for (const scheme of ['light', 'dark'] as const) {
      await openAi(page, user)
      await applyTheme(page, scheme)
      const need = (what: string, ratio: number, min: number) => {
        console.log(`TC-E-2935 ${scheme} ${what}: ${ratio.toFixed(2)}`)
        if (ratio < min) found.push(`${scheme} ${what} ${ratio.toFixed(2)} < ${min}`)
      }
      const icon = (provider: 'anthropic' | 'openai' | 'gemini') => cardOf(page, provider).locator('[data-slot="badge"] svg').first()
      need('connected icon', (await measureContrast(icon('anthropic'))).ratio, 3)
      need('refused icon', (await measureContrast(icon('openai'))).ratio, 3)
      need('muted icon', (await measureContrast(icon('gemini'))).ratio, 3)
      for (const p of ['anthropic', 'openai', 'gemini'] as const) {
        const text = cardOf(page, p).locator('[data-slot="badge"]').first()
        need(`${p} status text`, (await measureContrast(text)).ratio, 4.5)
      }
      await btn(cardOf(page, 'anthropic'), 'Test connection').focus()
    }
    expect(found).toEqual([])
  })
})
