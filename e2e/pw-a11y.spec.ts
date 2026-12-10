import AxeBuilder from './lib/axe.ts'
import { expect, test } from '@playwright/test'
import type { Scheme } from './lib/hc.ts'
import { switchInPlace } from './lib/i18n.ts'
import { openPw, PW_STATES, ringCard, seedPwA } from './lib/pw.ts'
import { stateTests } from './lib/state-tests.ts'
import { applyTheme } from './lib/vcg.ts'

test.use({ locale: 'en-US' })

const VARIANTS = ['light', 'dark', 'th-light', 'th-dark'] as const

test.describe('axe on every state of the weights ring and trade list', () => {
  stateTests({
    id: 'TC-E-2208',
    title: 'no axe violation on a weights ring state',
    states: PW_STATES,
    variants: VARIANTS,
    seed: () => seedPwA(),
    enter: async (page, state, ctx, variant) => {
      await state.run(page, ctx)
      if (String(variant).startsWith('th')) await switchInPlace(page, 'th')
      await applyTheme(page, (String(variant).endsWith('dark') ? 'dark' : 'light') as Scheme)
    },
    check: async (page, state) => {
      // color-contrast stays out as in the other walkers (owner decision 2026-12-07); TC-E-2207 measures the slice colours.
      const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('[aria-label="Account menu"]').exclude('[aria-label="เมนูบัญชี"]')
      const result = await (state.modal ? builder.disableRules(['aria-hidden-focus']) : builder).analyze()
      const serious = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
      expect(serious.map((v) => `${state.name}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
    },
  })
})

// TC-E-2207: every legend swatch reaches 3:1 against the card it sits on (WCAG 1.4.11), in both schemes.
for (const scheme of ['light', 'dark'] as const) {
  test(`TC-E-2207: the slice colours reach 3:1 against the card (${scheme})`, async ({ page }) => {
    const { user, portfolios } = await seedPwA()
    await openPw(page, user, `/portfolios/${portfolios.Dime.id}?tab=weights`)
    await applyTheme(page, scheme)
    await ringCard(page).getByRole('button', { name: /^Other/ }).waitFor()
    const ratios = await ringCard(page).evaluate((card) => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      const rgb = (css: string) => {
        ctx.clearRect(0, 0, 1, 1)
        ctx.fillStyle = '#000'
        ctx.fillStyle = css
        ctx.fillRect(0, 0, 1, 1)
        const d = ctx.getImageData(0, 0, 1, 1).data
        return [d[0]!, d[1]!, d[2]!]
      }
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
        return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!)
      }
      const bg = rgb(getComputedStyle(card).backgroundColor)
      return [...card.querySelectorAll<HTMLElement>('span[aria-hidden="true"].rounded-sm')].map((s) => {
        const a = lum(rgb(getComputedStyle(s).backgroundColor))
        const b = lum(bg)
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
      })
    })
    expect(ratios.length).toBeGreaterThanOrEqual(9)
    for (const r of ratios) expect(r).toBeGreaterThanOrEqual(3)
  })
}
