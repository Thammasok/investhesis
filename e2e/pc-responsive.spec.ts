import { expect, test } from '@playwright/test'
import { PC_STATES, seedPcA } from './lib/pc.ts'
import { stateTests } from './lib/state-tests.ts'

test.use({ viewport: { width: 360, height: 740 }, locale: 'en-US' })

test.describe('TC-E-2020 portfolio currency screens at 360 px', () => {
  stateTests({
    id: 'TC-E-2020',
    title: 'no sideways scroll at 360 px',
    states: PC_STATES,
    seed: () => seedPcA(),
    enter: (page, state, ctx) => state.run(page, ctx),
    check: async (page, state) => {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, `${state.name} scrolls sideways`).toBeLessThanOrEqual(0)
      const dialog = page.getByRole('dialog').last()
      if (state.modal && (await dialog.count())) {
        const box = await dialog.boundingBox()
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360.5)
        expect(box?.x ?? 0).toBeGreaterThanOrEqual(-0.5)
      }
    },
  })
})
