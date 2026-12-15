import { expect, test } from '@playwright/test'
import { expectNoEnglish, hasThai, switchInPlace } from './lib/i18n.ts'
import { openPw, seedPwA } from './lib/pt.ts'

test.use({ locale: 'en-US' })

test('TC-E-2305: in Thai the tab texts are Thai, on all three tabs', async ({ page }) => {
  const { user, portfolios } = await seedPwA()
  await openPw(page, user, `/portfolios/${portfolios.Dime.id}`)
  await switchInPlace(page, 'th')
  const tabs = page.getByRole('tablist').getByRole('tab')
  await expect(tabs).toHaveCount(3)
  for (const text of await tabs.allInnerTexts()) expect(hasThai(text)).toBe(true)
  const allow = [/NVDA|AAPL|MSFT|AMD|PTT|CPALL|AOT|SCB|BDMS|KBANK|ADVANC|Incorporated|Public|Company|Sold|Dime|Inc|Out|OLD|add|PW|SENTINEL|NOTE/]
  await expectNoEnglish(page, 'tabs Stocks (Thai)', allow)
  await tabs.nth(1).click()
  await expect(page.getByTestId('ring-centre')).toBeVisible()
  await expectNoEnglish(page, 'tabs Weights (Thai)', allow)
})
