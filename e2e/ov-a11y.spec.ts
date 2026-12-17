import AxeBuilder, { recordContrast } from './lib/axe.ts'
import { expect, test } from '@playwright/test'
import { measureContrast } from './lib/contrast.ts'
import { inVariant, OV_STATES, section, seedOvStates, totalOf, type OvStates } from './lib/ov.ts'
import { stateTests } from './lib/state-tests.ts'

test.use({ locale: 'en-US', viewport: { width: 1280, height: 900 } })

const VARIANTS = ['light', 'dark', 'th-light', 'th-dark'] as const

// One seed per worker for every state: none of them writes (stateTests makes a worker fixture per call, so the seed is shared here).
let seeded: Promise<OvStates> | undefined
const sharedSeed = () => (seeded ??= seedOvStates())

test.describe('axe on every overview state (variants light, dark, Thai light, Thai dark)', () => {
  OV_STATES.forEach((state) =>
    stateTests({
      id: 'TC-E-3189',
      title: 'no axe violation on the overview',
      states: [state],
      variants: VARIANTS,
      seed: sharedSeed,
      enter: async (page, s, ctx, variant) => {
        await s.run(page, ctx)
        await inVariant(page, variant)
      },
      check: async (page, s, _ctx, variant) => {
        const builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).exclude('[aria-label="Account menu"]').exclude('[aria-label="เมนูบัญชี"]')
        const result = await builder.analyze()
        const serious = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        expect(serious.map((v) => `${s.name} (${variant}): ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
      },
    }),
  )
})

// TC-E-3190: the contrast of the overview's own text. The ratios are recorded and not enforced (owner decision 2026-12-07, lib/axe.ts: the palette of
// 18f0a7f fails AA in a few token uses); the swatches are `aria-hidden` and every part also has its name and figure as text, so colour is never the only carrier.
test.describe('contrast of the overview text (recorded)', () => {
  for (const name of ['overview-full', 'overview-no-rate'] as const) {
    stateTests({
      id: 'TC-E-3190',
      title: 'the contrast of the overview text',
      states: OV_STATES.filter((s) => s.name === name),
      variants: VARIANTS,
      seed: sharedSeed,
      enter: async (page, s, ctx, variant) => {
        await s.run(page, ctx)
        await inVariant(page, variant)
      },
      check: async (page, s, _ctx, variant) => {
        recordContrast(`${s.name} Total (${variant})`, (await measureContrast(totalOf(page))).ratio, 4.5)
        recordContrast(`${s.name} muted figure (${variant})`, (await measureContrast(section(page).locator('p.text-muted-foreground').first())).ratio, 4.5)
        if (s.name === 'overview-no-rate') {
          recordContrast(`not counted suffix (${variant})`, (await measureContrast(section(page).locator('dd span.text-muted-foreground').first())).ratio, 4.5)
          recordContrast(`Set the rate link (${variant})`, (await measureContrast(section(page).getByRole('alert').getByRole('link'))).ratio, 4.5)
          recordContrast(`alert text (${variant})`, (await measureContrast(section(page).getByRole('alert').locator('p').first())).ratio, 4.5)
        }
        // The swatches are never the only carrier: each is aria-hidden, in a row that names the part and shows its share.
        const swatches = section(page).locator('td span.rounded-sm')
        expect(await swatches.count()).toBeGreaterThan(0)
        for (const hidden of await swatches.evaluateAll((els) => els.map((e) => e.getAttribute('aria-hidden')))) expect(hidden).toBe('true')
      },
    })
  }
})
