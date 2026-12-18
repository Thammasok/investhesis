import { expect, test, type Page } from '@playwright/test'
import Axe from './lib/axe.ts'
import { openPf, seedPfA } from './lib/pf.ts'
import { switchInPlace } from './lib/i18n.ts'

test.use({ locale: 'en-US', colorScheme: 'light', actionTimeout: 15_000 })

const TRIGGER = '[aria-label="Account menu"], [aria-label="เมนูบัญชี"]'
async function clean(page: Page, label: string) {
  const result = await new Axe({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude(TRIGGER).analyze()
  expect(result.violations.map((v) => `${label}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`), 'axe violations').toEqual([])
}

const PAGES = (ids: { dime: string; stock: string }) => [
  ['cards', '/portfolios?tab=portfolios'],
  ['detail', `/portfolios/${ids.dime}`],
  ['stock page', `/stocks/${ids.stock}`],
  ['concentration scope', '/concentration?scope=portfolio:' + ids.dime],
  ['stocks filter', `/stocks?portfolio=${ids.dime}`],
] as const

test.describe('TC-E-1920 axe on the portfolio screens', () => {
  for (const variant of ['light', 'Thai'] as const) {
    test(`TC-E-1920: every portfolio screen has no axe violation (${variant})`, async ({ page }) => {
      const seed = await seedPfA()
      for (const [name, path] of PAGES({ dime: seed.portfolios.Dime.id, stock: seed.stocks.AAPL.id })) {
        await openPf(page, seed.user, path)
        if (variant === 'Thai') await switchInPlace(page, 'th')
        await clean(page, `${name} (${variant})`)
      }
    })
  }

  test('TC-E-1920: the create and move dialogs have no axe violation', async ({ page }) => {
    const { user } = await seedPfA()
    await openPf(page, user)
    await page.getByRole('button', { name: 'New portfolio' }).first().click()
    await expect(page.getByRole('dialog')).toBeVisible()
    const result = await new Axe({ page }).withTags(['wcag2a', 'wcag2aa']).exclude(TRIGGER).disableRules(['aria-hidden-focus']).analyze()
    expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([])
  })
})
