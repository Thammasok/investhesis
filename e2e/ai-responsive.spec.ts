import { expect, test } from '@playwright/test'
import { AI_STATES, btn, cardOf, dialogOf, openAccountMenu, openAi, seedAiA } from './lib/ai.ts'
import type { Scheme } from './lib/hc.ts'
import { switchInPlace } from './lib/i18n.ts'
import { stateTests } from './lib/state-tests.ts'
import { openSignedIn } from './lib/kit.ts'
import { pageOverflow } from './lib/st.ts'
import { applyTheme } from './lib/vcg.ts'

test.use({ locale: 'en-US' })

test.describe('AI providers at 360 px', () => {
  stateTests({
    id: 'TC-E-2936',
    title: 'at 360 x 800 nothing overflows, dialogs fit, buttons are at least 24 px and dialog buttons stack (variants light, Thai light)',
    states: AI_STATES,
    variants: ['light', 'th-light'] as const,
    seed: () => seedAiA(),
    enter: async (page, state, ctx, variant) => {
      await page.setViewportSize({ width: 360, height: 800 })
      await state.run(page, ctx)
      if (variant === 'th-light') await switchInPlace(page, 'th')
      await applyTheme(page, 'light' as Scheme)
    },
    check: async (page, state) => {
      expect(await pageOverflow(page), `${state.name} overflow`).toBeLessThanOrEqual(0)
      const dialog = page.locator('[role="dialog"], [role="alertdialog"]').first()
      if (state.modal && state.name !== 'account-menu') {
        const box = (await dialog.boundingBox())!
        expect(box.x, `${state.name} left`).toBeGreaterThanOrEqual(-1)
        expect(box.x + box.width, `${state.name} right`).toBeLessThanOrEqual(361)
        const buttons = await dialog.getByRole('button').all()
        const boxes = await Promise.all(buttons.map((b) => b.boundingBox()))
        for (const b of boxes.filter((x): x is NonNullable<typeof x> => x !== null)) {
          expect(b.width, `${state.name} button width`).toBeGreaterThanOrEqual(24)
          expect(b.height, `${state.name} button height`).toBeGreaterThanOrEqual(24)
        }
        // stacked: the two footer buttons share no row
        const footerButtons = boxes.filter((x): x is NonNullable<typeof x> => x !== null).slice(-2)
        if (state.name.startsWith('connect') || state.name === 'change') expect(Math.abs(footerButtons[0]!.y - footerButtons[1]!.y), `${state.name} stacked`).toBeGreaterThan(20)
      }
      for (const b of await page.getByRole('main').getByRole('button').all()) {
        const box = await b.boundingBox()
        if (box) {
          expect(box.width).toBeGreaterThanOrEqual(24)
          expect(box.height).toBeGreaterThanOrEqual(24)
          expect(box.x + box.width).toBeLessThanOrEqual(361)
        }
      }
    },
  })
})

test.describe('AI providers across widths', () => {
  test('TC-E-2937: the list is stacked below 640 px and two columns from it, cards stay within max-w-3xl, nothing overflows', async ({ page }) => {
    test.setTimeout(120_000)
    const { user } = await seedAiA()
    for (const width of [639, 640, 768, 1024]) {
      await page.setViewportSize({ width, height: 900 })
      await openAi(page, user)
      expect(await pageOverflow(page), `${width} overflow`).toBeLessThanOrEqual(0)
      const dl = cardOf(page, 'anthropic').locator('dl')
      const columns = await dl.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)
      expect(columns, `${width} columns`).toBe(width >= 640 ? 2 : 1)
      const card = (await cardOf(page, 'anthropic').boundingBox())!
      expect(card.width, `${width} card`).toBeLessThanOrEqual(768 + 1)
      await openAccountMenu(page)
      const menu = (await page.getByRole('menu').boundingBox())!
      expect(menu.x).toBeGreaterThanOrEqual(0)
      expect(menu.x + menu.width).toBeLessThanOrEqual(width)
      expect(menu.y + menu.height).toBeLessThanOrEqual(900)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('menu')).toBeHidden()
    }
    void [btn, dialogOf, openSignedIn]
  })
})
